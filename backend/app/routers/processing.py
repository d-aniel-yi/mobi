from fastapi import APIRouter, HTTPException, Query, Depends, Path, Body, Header, Response
from fastapi.responses import JSONResponse
from typing import Optional, List, Dict, Any, Tuple
import os
from sqlalchemy.orm import Session
from app.core.config import get_settings
from app.services.preview_service import generate_preview
from app.db.database import get_db
from app.services.auth import get_current_active_user
from app.db import models
from app.schemas import measurement as measurement_schema
from app.schemas.plot_data import IntensityProfileResponse
from app.crud import crud_image, crud_measurement
from app.services import sam_service, plot_service
from app.core.caching import build_measurement_profile_etag
from app.schemas.sam import SamPromptCreate
from fastapi import status
from app.utils.measurement_utils import calculate_polygon_area
from app.services.sam_utils import _convert_mask_to_polygon_and_scale
from celery.result import AsyncResult
import logging

# Import new schemas and task for batch processing
from app.schemas.feature_recognition import BatchFolderTemplateMatchRequest
from app.schemas.task import TaskCreatedResponse # Assuming this is a generic response for task creation
from app.services.task_queue.tasks import perform_template_matching_task
from app.crud import crud_template # To check template existence
import uuid # For converting template_id string to UUID

settings = get_settings()
router = APIRouter()
logger = logging.getLogger(__name__)

@router.post("/processing/preview/{processor_type}/{image_id}")
async def preview_processing(
    image_id: str,
    processor_type: str = Path(..., enum=["threshold", "filter", "edges", "detect", "adjust"]),
    threshold_value: int = Query(127, ge=0, le=255, description="Threshold value (for threshold type)"),
    max_value: int = Query(255, ge=0, le=255, description="Maximum value (for threshold type)"),
    threshold_type: int = Query(0, ge=0, le=4, description="Threshold type (for threshold type)"),
    filter_type: str = Query(None, enum=["blur", "gaussian", "median"], description="Filter type (for filter type)"),
    kernel_size: int = Query(3, ge=1, le=31, description="Kernel size (for filter type)"),
    method: str = Query(None, enum=["canny", "sobel", "laplacian"], description="Edge detection method (for edges type)"),
    threshold1: int = Query(100, ge=0, le=255, description="First threshold for Canny (for edges type)"),
    threshold2: int = Query(200, ge=0, le=255, description="Second threshold for Canny (for edges type)"),
    feature_type: str = Query(None, enum=["circles", "lines", "corners", "rectangles"], description="Feature type (for detect type)"),
    autoAdjust: bool = Query(True, description="Whether to auto-adjust (for adjust type)"),
    brightness: float = Query(0, ge=-100, le=100, description="Brightness adjustment value (for adjust type)"),
    contrast: float = Query(0, ge=-100, le=100, description="Contrast adjustment value (for adjust type)"),
    preview_width: int = Query(200, ge=50, le=800, description="Width of preview image"),
    preview_height: int = Query(150, ge=50, le=600, description="Height of preview image"),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_active_user)
):
    """
    Generate a lightweight preview of image processing without saving the changes.
    Returns a base64 encoded small image for preview purposes.
    
    Works with both owned and shared images.
    
    Parameters depend on the processor_type:
    - threshold: threshold_value, max_value, threshold_type
    - filter: filter_type, kernel_size
    - edges: method, threshold1, threshold2
    - detect: feature_type
    - adjust: autoAdjust, brightness, contrast
    
    Common parameters:
    - preview_width: Width of the preview image
    - preview_height: Height of the preview image
    
    Returns a base64 encoded image string.
    """
    try:
        # Get image from database, allowing access to shared images too
        db_image = crud_image.get_accessible_image_by_id(db, image_id, current_user.id)
        if not db_image:
            raise HTTPException(status_code=404, detail="Image not found or you don't have access to it")
        
        # Get image path
        img_path = os.path.join(settings.UPLOAD_DIR, db_image.filename)
        if not os.path.exists(img_path):
            raise HTTPException(status_code=404, detail="Image file not found")
        
        # Build parameters based on processor type
        params = {}
        if processor_type == "threshold":
            params = {
                "threshold_value": threshold_value,
                "max_value": max_value,
                "threshold_type": threshold_type
            }
        elif processor_type == "filter":
            if not filter_type:
                raise HTTPException(status_code=400, detail="filter_type is required for filter processing")
            params = {
                "filter_type": filter_type,
                "kernel_size": kernel_size
            }
        elif processor_type == "edges":
            if not method:
                raise HTTPException(status_code=400, detail="method is required for edge detection")
            params = {
                "method": method,
                "threshold1": threshold1,
                "threshold2": threshold2
            }
        elif processor_type == "detect":
            if not feature_type:
                raise HTTPException(status_code=400, detail="feature_type is required for feature detection")
            params = {
                "feature_type": feature_type
            }
        elif processor_type == "adjust":
            params = {
                "autoAdjust": autoAdjust
            }
            # Only include brightness and contrast if not auto-adjusting
            if not autoAdjust:
                params["brightness"] = brightness
                params["contrast"] = contrast
        
        # Generate preview
        preview_image = await generate_preview(
            img_path, 
            processor_type, 
            params, 
            preview_width, 
            preview_height
        )
        
        return {"preview_image": preview_image}
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error in preview processing endpoint: {e}")
        raise HTTPException(status_code=500, detail=f"Error generating preview: {str(e)}")

@router.post("/processing/batch/folder_template_match", response_model=TaskCreatedResponse, status_code=status.HTTP_202_ACCEPTED)
async def batch_folder_template_match(
    request_data: BatchFolderTemplateMatchRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_active_user)
):
    """
    Triggers a batch template matching process on all images within a specified folder for the current user.
    This can include SAM-based segmentation if requested.
    """
    logger.info(f"[API_PROCESSING] Received batch folder template match request for folder: '{request_data.target_folder_path}' by user {current_user.id}")
    logger.info(f"[API_PROCESSING] Template ID: {request_data.template_match_params.template_id}")
    logger.info(f"[API_PROCESSING] Options - Create Segmentations: {request_data.template_match_params.create_segmentations}, Create Rectangles: {request_data.template_match_params.create_rectangles}")

    # 1. Validate template_id (optional early check, task also validates)
    try:
        template_uuid = uuid.UUID(str(request_data.template_match_params.template_id))
        db_template = crud_template.get_template(db, template_id=template_uuid)
        if not db_template or db_template.user_id != current_user.id:
            logger.warning(f"[API_PROCESSING] Template {template_uuid} not found or not owned by user {current_user.id}.")
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Template {template_uuid} not found or not accessible."
            )
    except ValueError:
        logger.warning(f"[API_PROCESSING] Invalid template_id format: {request_data.template_match_params.template_id}")
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Invalid template_id format."
        )
    
    # 2. Dispatch the perform_template_matching_task
    try:
        task = perform_template_matching_task.delay(
            user_id=str(current_user.id),
            template_id=str(request_data.template_match_params.template_id),
            matching_threshold=request_data.template_match_params.matching_threshold,
            target_folder_path=request_data.target_folder_path, # This is the key for folder processing
            target_image_id=None, # Explicitly None for folder mode
            create_segmentations=request_data.template_match_params.create_segmentations,
            create_rectangles=request_data.template_match_params.create_rectangles
        )
        logger.info(f"[API_PROCESSING] Dispatched perform_template_matching_task {task.id} for folder '{request_data.target_folder_path}'.")
        return {"task_id": task.id, "status": "PENDING"} # Standard response for task creation
    
    except Exception as e:
        logger.error(f"[API_PROCESSING] Failed to dispatch perform_template_matching_task for folder '{request_data.target_folder_path}': {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to start batch template matching task: {str(e)}"
        )

@router.post("/sam/polygon", response_model=measurement_schema.Measurement)
async def generate_sam_polygon(
    prompt_data: SamPromptCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_active_user),
):
    """
    Generates a polygon measurement for an image using SAM based on a point or box prompt.

    - **image_id**: ID of the image to process.
    - **prompt_type**: 'point' or 'box'.
    - **point_coords**: [x, y] if prompt_type is 'point'.
    - **box_coords**: [x_min, y_min, x_max, y_max] if prompt_type is 'box'.

    Returns the created measurement data.
    """
    logger.debug(f"[API_PROCESSING] SAM request for image_id: {prompt_data.image_id}, type: {prompt_data.prompt_type}")
    
    db_image = crud_image.get_accessible_image_by_id(db, image_id=prompt_data.image_id, user_id=current_user.id)
    if not db_image:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, 
            detail="Image not found or user does not have access."
        )

    image_path = os.path.join(settings.UPLOAD_DIR, db_image.filename)
    if not os.path.exists(image_path):
        logger.debug(f"Image file not found on disk: {image_path} for image_id: {db_image.id}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, 
            detail="Image file not found on server."
        )

    try:
        async_result_from_sam: Optional[AsyncResult] = None
        label_suffix = ""

        if prompt_data.prompt_type == 'point':
            if prompt_data.point_coords is None: # Should be caught by Pydantic validator
                raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Missing point_coords for point prompt.")
            logger.info(f"[API_PROCESSING] Point prompt: {prompt_data.point_coords}")
            async_result_from_sam = sam_service.predict_polygon_from_point(
                image_id=str(db_image.id),
                image_path=image_path,
                point_coords=prompt_data.point_coords
            )
            label_suffix = f"Point@({prompt_data.point_coords[0]},{prompt_data.point_coords[1]})"
        elif prompt_data.prompt_type == 'box':
            if prompt_data.box_coords is None: # Should be caught by Pydantic validator
                raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Missing box_coords for box prompt.")
            logger.info(f"[API_PROCESSING] Box prompt: {prompt_data.box_coords}")
            async_result_from_sam = sam_service.predict_polygon_from_box(
                image_id=str(db_image.id),
                image_path=image_path,
                box_coords=prompt_data.box_coords
            ) 
            label_suffix = f"Box@[{prompt_data.box_coords[0]},{prompt_data.box_coords[1]},{prompt_data.box_coords[2]},{prompt_data.box_coords[3]}]"
        else:
            # Should be caught by Pydantic model if Literal type is effective
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Invalid prompt_type.")

        if not async_result_from_sam:
            logger.error(f"[API_PROCESSING] SAM service call for image {db_image.id} (type: {prompt_data.prompt_type}) did not return an AsyncResult object.")
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="SAM service failed to initiate prediction task."
            )

        try:
            logger.info(f"[API_PROCESSING] Waiting for SAM mask task {async_result_from_sam.id} to complete...")
            # Get the actual result from the GPU mask prediction task (predict_mask_gpu_task)
            # This result is a Dict: {"batched_mask_results": [...], "score": ..., "original_size_hw_echo": ..., "input_size_hw_echo": ...}
            gpu_task_result = async_result_from_sam.get(timeout=60) # Wait for GPU task (e.g., 60s timeout)
            logger.info(f"[API_PROCESSING] SAM mask task {async_result_from_sam.id} completed. Result: {gpu_task_result is not None}")

        except TimeoutError:
            logger.error(f"[API_PROCESSING] SAM mask prediction task {async_result_from_sam.id} timed out.")
            raise HTTPException(status_code=status.HTTP_408_REQUEST_TIMEOUT, detail="SAM mask prediction timed out.")
        except Exception as e_get:
            logger.error(f"[API_PROCESSING] Error getting result from SAM mask task {async_result_from_sam.id}: {e_get}", exc_info=True)
            raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"SAM mask prediction failed: {str(e_get)}")

        if not gpu_task_result or not isinstance(gpu_task_result, dict):
            logger.error(f"[API_PROCESSING] SAM mask prediction task {async_result_from_sam.id} returned invalid data structure: {gpu_task_result}")
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="SAM mask prediction returned an invalid data structure."
            )

        batched_results = gpu_task_result.get("batched_mask_results")
        if not batched_results or not isinstance(batched_results, list) or len(batched_results) == 0:
            logger.error(f"[API_PROCESSING] SAM mask prediction task {async_result_from_sam.id} 'batched_mask_results' is missing, empty, or not a list: {batched_results}")
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="SAM mask prediction did not return any mask results."
            )
        
        # For point/single box polygon, we expect one primary result
        first_result = batched_results[0]
        if not isinstance(first_result, dict) or "mask_serialized" not in first_result or "score" not in first_result:
            logger.error(f"[API_PROCESSING] First result in 'batched_mask_results' from task {async_result_from_sam.id} is invalid: {first_result}")
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="SAM mask prediction result item is invalid."
            )
            
        serialized_mask = first_result["mask_serialized"]
        iou_score = first_result.get("score", 0.0) # score should be present based on check above
        
        # original_size_hw and input_size_hw are still top-level in gpu_task_result
        original_size_hw = gpu_task_result.get("original_size_hw_echo")
        input_size_hw = gpu_task_result.get("input_size_hw_echo")

        if not original_size_hw or not input_size_hw:
            logger.error(f"[API_PROCESSING] Mask task {async_result_from_sam.id} result missing original_size_hw_echo or input_size_hw_echo. GPU Task Result: {gpu_task_result}")
            # Fallback for original_size_hw might be from db_image, but input_size_hw is critical from task.
            original_size_hw = original_size_hw or (db_image.height, db_image.width) # Fallback if None
            if not input_size_hw: # Critical
                 raise HTTPException(status_code=500, detail="SAM processing error: Missing critical size information from mask task.")

        logger.info(f"[API_PROCESSING] Deserializing mask for {db_image.id} from task {async_result_from_sam.id}. Original HW: {original_size_hw}, Input HW: {input_size_hw}")
        mask_np = sam_service._deserialize_mask(serialized_mask)
        
        sam_points_list_of_dicts = _convert_mask_to_polygon_and_scale(
            mask_np=mask_np,
            original_image_size_hw=original_size_hw, # Tuple (H, W)
            sam_input_image_size_hw=input_size_hw    # Tuple (H, W)
        )
        
        if not sam_points_list_of_dicts:
            logger.warning(f"[API_PROCESSING] SAM polygon conversion failed for image {db_image.id}, prompt {prompt_data.prompt_type}, task {async_result_from_sam.id}.")
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"SAM could not generate a valid polygon. Mask might be generated, but polygon conversion failed."
            )
        logger.info(f"[API_PROCESSING] SAM polygon generated for {db_image.id} with {len(sam_points_list_of_dicts)} points.")

        pixel_value = 0.0
        unit = "px²"
        if sam_points_list_of_dicts and len(sam_points_list_of_dicts) >= 3:
            point_tuples_for_area_calc: List[Tuple[float, float]] = [(p['x'], p['y']) for p in sam_points_list_of_dicts]
            pixel_value = calculate_polygon_area(point_tuples_for_area_calc)

        calculated_value = pixel_value
        if db_image.scale_pixels and db_image.scale_real_world_value and db_image.scale_unit:
            if db_image.scale_pixels > 0:
                try:
                    scale_factor = db_image.scale_real_world_value / db_image.scale_pixels
                    calculated_value = pixel_value * (scale_factor ** 2)
                    unit = f"{db_image.scale_unit}²"
                except ZeroDivisionError:
                    logger.debug(f"Warning: Image {db_image.id} has scale_pixels set to zero.")
            else:
                logger.debug(f"Warning: Image {db_image.id} has non-positive scale_pixels.")
        
        final_calculated_value = round(calculated_value, 3)

        figure_meta = {
            "iou_score": iou_score,
            "source": "sam_tool",
            "prompt_type": prompt_data.prompt_type
        }

        # Determine label class, color, and label if a default class was provided
        selected_label_class = None
        final_color = "#FF0000"
        final_label = f"SAM Polygon ({label_suffix})"
        final_label_class_id = None

        try:
            if getattr(prompt_data, 'label_class_id', None):
                selected_label_class = (
                    db.query(models.LabelClass)
                    .filter(
                        models.LabelClass.id == str(prompt_data.label_class_id),
                        models.LabelClass.user_id == str(current_user.id),
                    )
                    .first()
                )
        except Exception:
            selected_label_class = None

        if selected_label_class is not None:
            final_color = selected_label_class.color or final_color
            final_label_class_id = selected_label_class.id
            # Build a class-based label like "{ClassName}-N"
            try:
                existing_count = (
                    db.query(models.Measurement)
                    .filter(
                        models.Measurement.image_id == str(db_image.id),
                        models.Measurement.user_id == str(current_user.id),
                        models.Measurement.measurement_type == "polygon",
                        models.Measurement.label_class_id == selected_label_class.id,
                    )
                    .count()
                )
            except Exception:
                existing_count = 0
            final_label = f"{selected_label_class.name}-{existing_count + 1}"

        measurement_in = measurement_schema.MeasurementCreate(
            image_id=db_image.id,
            measurement_type="polygon", 
            points=sam_points_list_of_dicts, 
            figure_metadata=figure_meta,    
            label=final_label,
            value=final_calculated_value, 
            unit=unit,                     
            color=final_color,
            label_class_id=final_label_class_id
        )
        
        measurement_in_dict = measurement_in.model_dump(exclude_unset=True)
        new_measurement = crud_measurement.create_measurement(
            db=db, 
            measurement_data=measurement_in_dict, 
            user_id=current_user.id 
        )
        return new_measurement

    except FileNotFoundError as e:
        logger.error(f"SAM Model related FileNotFoundError: {e}")
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="SAM model components unavailable.")
    except HTTPException:
        raise
    except Exception as e:
        # Log the specific error before raising a generic HTTP 500
        logger.error(f"Error generating SAM polygon for image_id {prompt_data.image_id}: {e}", exc_info=True)
        # Ensure the original print statement is captured by logger if it was providing unique info.
        # print(f"Error generating SAM polygon for image_id {prompt_data.image_id}: {e}") 
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Failed to generate SAM polygon: {str(e)}")

@router.get("/images/{image_id}/measurements/{measurement_id}/intensity-profile", response_model=IntensityProfileResponse)
async def get_measurement_intensity_profile(
    response: Response,
    image_id: str = Path(..., title="The ID of the image"),
    measurement_id: str = Path(..., title="The ID of the measurement"),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_active_user),
    if_none_match: str | None = Header(default=None, alias="If-None-Match")
):
    """
    Retrieves the grayscale intensity profile for a given distance measurement on an image.
    """
    try:
        # Before computing, build an ETag and honor conditional requests
        db_image = crud_image.get_accessible_image_by_id(db, image_id=image_id, user_id=current_user.id)
        if not db_image:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image not found or user does not have access.")

        db_measurement = crud_measurement.get_measurement(db, measurement_id=measurement_id, user_id=current_user.id)
        if not db_measurement or db_measurement.image_id != image_id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Measurement not found or not part of the image.")

        etag = build_measurement_profile_etag(
            profile_type="intensity",
            image_id=str(db_image.id),
            measurement_id=str(db_measurement.id),
            image_updated_at=db_image.updated_at,
            measurement_updated_at=db_measurement.updated_at,
            image_scale_pixels=db_image.scale_pixels,
            image_scale_real_world_value=db_image.scale_real_world_value,
            image_scale_unit=db_image.scale_unit,
            image_rotation_angle=db_image.current_rotation_angle,
        )

        if if_none_match and if_none_match == etag:
            # Not modified: return empty body with ETag header
            return Response(status_code=status.HTTP_304_NOT_MODIFIED, headers={"ETag": etag})

        profile_data = await plot_service.get_intensity_profile(
            db=db, 
            image_id=image_id, 
            measurement_id=measurement_id, 
            current_user=current_user
        )
        if not profile_data:
            # This case might be handled within the service by raising HTTPException directly
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Intensity profile not available or measurement not suitable.")
        if response is not None:
            response.headers["ETag"] = etag
            response.headers["Cache-Control"] = "private, max-age=600, stale-while-revalidate=60"
            response.headers["Vary"] = "Authorization, If-None-Match"
        return profile_data
    except HTTPException as http_exc:
        raise http_exc
    except Exception as e:
        # Log the exception for debugging
        logger.error(f"Error in get_measurement_intensity_profile endpoint: {e}")
        # Consider logging traceback for more details: import traceback; traceback.print_exc()
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))
