from fastapi import APIRouter, Depends, HTTPException, status, Path, Body, Query, Header, Response
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session
from typing import List, Tuple, Optional, Dict, Set, Any
import os
import cv2
import numpy as np
import logging
from pydantic import BaseModel, Field
import statistics # For median, potentially stddev
import traceback

from app.db import models
from app.schemas.measurement import (
    Measurement, 
    MeasurementCreate, 
    MeasurementUpdate, 
    MeasurementTypeEnum, 
    Point,
    MeasurementBatchUpdateRequest,
    MeasurementBatchUpdateResponse,
    FolderMeasurementDataSchema,
    FolderMeasurementsRequest,
    FolderMeasurementSummaryStatsSchema, # Import needed for constructing summary
    MeasurementOptimizeRequest, # <<< Add new import
    MeasurementDeleteResponse, # Ensure this is imported
    MeasurementBatchDeleteResponse # Ensure it's imported
)
# Plot data schemas and services
from app.schemas.plot_data import ContourProfileResponse # Added for contour plot
from app.services.plot_service import get_contour_profile # Added for contour plot
from app.core.caching import build_measurement_profile_etag

from app.crud import crud_measurement, crud_image, crud_label_class
from app.services.auth import get_db, get_current_active_user
from app.services.path_optimization.optimizers import optimize_path_graph_search, optimize_polygon_edges
from app.services.path_optimization.point_snapping import snap_endpoints_to_edges
from app.core.config import get_settings
from app.schemas import processing as processing_schema
from app.services import measurement_processing_service
from app.services import polygon_conversion_service # Added for the new service

settings = get_settings()
router = APIRouter()

# Initialize logger for this module
logger = logging.getLogger(__name__)

# Define an absolute path *inside the container* for debug images
DEBUG_OPTIMIZATION_DIR = "/app/debug_optimization_output" # Renamed from DEBUG_SNAKE_DIR
# Ensure BASE_DIR is available if needed, assuming settings provides it or adjust path
# DEBUG_OPTIMIZATION_DIR = os.path.join(settings.BASE_DIR, "backend", "debug_optimization_output")

# --- Schema for Batch Delete Request Body --- 
class MeasurementBatchDeleteRequest(BaseModel):
    measurement_ids: List[str] = Field(..., description="List of measurement UUIDs to delete.")

@router.post("", response_model=Measurement)
async def create_measurement_endpoint(
    measurement_in: MeasurementCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_active_user)
):
    """
    Creates a new measurement for an image the user has access to (owned or shared).
    Handles standard paths, edge_path optimization, and interval region creation.
    """
    
    logger.info(f"[Create Measurement] Received raw input for type: {measurement_in.measurement_type}")
    # --- START DEBUG LOGGING --- 
    logger.info(f"[Create Measurement] Received raw input:")
    try:
        # Attempt to log the model dump, handle potential errors
        logger.info(f"{measurement_in.model_dump()}") 
    except Exception as log_err:
        logger.error(f"Error logging measurement_in dump: {log_err}")
        logger.info(f"measurement_in type: {type(measurement_in)}")
    logger.info(f"[Create Measurement] measurement_in.tool_mode = {getattr(measurement_in, 'tool_mode', 'NOT FOUND')}")
    # --- END DEBUG LOGGING ---
    
    db_image = crud_image.get_accessible_image_by_id(db, image_id=measurement_in.image_id, user_id=current_user.id)
    if not db_image:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image not found or user does not have access")

    # Validate label_class_id if provided
    if measurement_in.label_class_id:
        label_class = crud_label_class.get(db, id=measurement_in.label_class_id, user_id=current_user.id)
        if not label_class:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid label_class_id")

    measurement_data_to_create = measurement_in.model_dump(exclude_unset=True)
    measurement_type_value = measurement_in.measurement_type.value # Get the string value of the enum
    measurement_data_to_create['measurement_type'] = measurement_type_value # Ensure string value is used for DB
    
    original_points_data = measurement_data_to_create.get('points')
    # optimization_kwargs will be defined if needed for edge/polygon snapping
    optimization_kwargs: Dict[str, Any] = {} 

    # --- Handle INTERVAL_REGION --- 
    if measurement_in.measurement_type == MeasurementTypeEnum.INTERVAL_REGION:
        logger.info(f"Processing INTERVAL_REGION measurement.")
        if not measurement_in.figure_metadata:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="figure_metadata is required for interval_region.")

        source_id1 = measurement_in.figure_metadata.get('source_measurement_id1')
        source_id2 = measurement_in.figure_metadata.get('source_measurement_id2')
        interval_params = measurement_in.figure_metadata.get('interval_parameters')

        if not all([source_id1, source_id2, interval_params]):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing source_measurement_id1, source_measurement_id2, or interval_parameters in figure_metadata.")
        
        direction = interval_params.get('direction')
        interval_value = interval_params.get('interval_value')
        # interval_unit_from_meta = interval_params.get('interval_unit') # User-specified unit for the value, not directly used by service input

        if not all([direction, isinstance(interval_value, (int, float))]):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing or invalid direction or interval_value in interval_parameters.")

        # Prepare input for the service function
        service_calc_input = processing_schema.IntervalCalculationRequest(
            measurement_ids=[source_id1, source_id2],
            direction=direction,
            interval_value=float(interval_value),
            label_prefix="IntervalRegionInternalCalc" # Placeholder, not used for final label
        )

        try:
            interval_data = await measurement_processing_service.calculate_interval_distances(
                db=db,
                image_id=db_image.id,
                owner_id=current_user.id,
                calc_input=service_calc_input
            )
        except HTTPException as http_exc: # Catch HTTP exceptions from the service
            logger.error(f"Service error during interval region calculation: {http_exc.detail}")
            raise http_exc
        except Exception as e:
            logger.error(f"Unexpected error during interval region calculation: {e}", exc_info=True)
            raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Error calculating interval region data.")

        measurement_data_to_create['points'] = interval_data.polygon_points
        measurement_data_to_create['value'] = interval_data.average_distance
        measurement_data_to_create['unit'] = interval_data.unit
        measurement_data_to_create['control_points'] = [] # No direct control points for derived region
        # The label for the measurement itself will come from measurement_in.label (if provided)
        # figure_metadata is already part of measurement_data_to_create from model_dump()
        logger.info(f"Interval region data calculated. Points: {len(interval_data.polygon_points)}, AvgDist: {interval_data.average_distance} {interval_data.unit}")

    # --- Handle EDGE_PATH, DISTANCE or POLYGON (potentially with edge snapping) --- 
    elif measurement_type_value in [MeasurementTypeEnum.EDGE_PATH.value, MeasurementTypeEnum.POLYGON.value, MeasurementTypeEnum.DISTANCE.value]:
        is_edge_snap_mode = measurement_in.tool_mode in ['edge_path', 'distance_edge_snap']
        grayscale_image: Optional[np.ndarray] = None

        if is_edge_snap_mode:
            # --- Prepare graph parameters for optimization (ONLY for edge_snap_mode) --- 
            tool_params_from_input = measurement_in.tool_parameters or {}
            search_radius = tool_params_from_input.get('search_radius')
            
            # Debug logging to trace the parameter flow
            logger.info(f"[Create Measurement] search_radius from tool_parameters: {search_radius}")

            graph_params_from_input = {
                "graph_gaussian_sigma": measurement_in.graph_gaussian_sigma,
                "graph_snap_radius_percent": measurement_in.graph_snap_radius_percent,
                "graph_edge_method": measurement_in.graph_edge_method,
                "graph_canny_threshold1": measurement_in.graph_canny_threshold1,
                "graph_canny_threshold2": measurement_in.graph_canny_threshold2,
                "graph_enable_denoise": measurement_in.graph_enable_denoise,
                "graph_denoise_strength": measurement_in.graph_denoise_strength,
                "graph_base_cost": measurement_in.graph_base_cost,
                # Add mappings for other optimizer params from MeasurementCreate if they exist
                "graph_subdivision_threshold_px": getattr(measurement_in, 'graph_subdivision_threshold_px', None),
                "graph_snap_falloff_factor": getattr(measurement_in, 'graph_snap_falloff_factor', None),
                "graph_post_smoothing_sigma": getattr(measurement_in, 'graph_post_smoothing_sigma', None),
                "graph_use_astar": getattr(measurement_in, 'graph_use_astar', None),
                "graph_use_pyramid": getattr(measurement_in, 'graph_use_pyramid', None),
                "graph_pyramid_corridor_width_px": getattr(measurement_in, 'graph_pyramid_corridor_width_px', None),
            }
            
            current_optimization_kwargs = {} # Renamed to avoid conflict if defined outside
            if search_radius is not None:
                current_optimization_kwargs['search_radius'] = search_radius
                logger.info(f"[Create Measurement] Distance edge snap using search_radius: {search_radius}")

            logger.info(f"[Create Measurement] Unfiltered graph params for {measurement_type_value}: {graph_params_from_input.items()}")
            for key, value in graph_params_from_input.items():
                if value is None: 
                    continue
                
                new_key_map = {
                    'graph_base_cost': 'graph_base_cost',
                    'graph_gaussian_sigma': 'gaussian_sigma',
                    'graph_snap_radius_percent': 'snap_radius_percent',
                    'graph_subdivision_threshold_px': 'subdivision_threshold_px',
                    'graph_snap_falloff_factor': 'snap_falloff_factor',
                    'graph_post_smoothing_sigma': 'post_smoothing_sigma',
                    'graph_use_astar': 'use_astar',
                    'graph_use_pyramid': 'use_pyramid',
                    'graph_pyramid_corridor_width_px': 'pyramid_corridor_width_px'
                }
                # Preprocessing keys are handled internally by optimizers or not used directly
                preprocessing_keys_to_skip = [
                    'graph_edge_method', 'graph_canny_threshold1', 'graph_canny_threshold2', 
                    'graph_enable_denoise', 'graph_denoise_strength'
                ]
                if key in preprocessing_keys_to_skip:
                    continue

                if key in new_key_map:
                    current_optimization_kwargs[new_key_map[key]] = value
                else:
                    logger.warning(f"Skipping unknown graph parameter during mapping: {key}")
            
            optimization_kwargs = current_optimization_kwargs # Assign to the broader scope variable if needed by both edge/poly
            logger.info(f"[Create Measurement] Using filtered/renamed optimization kwargs for {measurement_type_value}: {optimization_kwargs}")
            # --- End parameter preparation ---

            logger.debug(f"Loading grayscale image for edge snapping ({measurement_type_value}, mode={measurement_in.tool_mode})")
            try:
                img_gray = cv2.imread(db_image.path, cv2.IMREAD_GRAYSCALE)
                if img_gray is not None and img_gray.ndim == 2:
                    grayscale_image = img_gray
                    logger.info(f"Grayscale image loaded for edge snapping ({img_gray.shape[1]}x{img_gray.shape[0]}).")
                else:
                    logger.warning(f"Image not suitable for grayscale refinement: {db_image.path}")
                    grayscale_image = None # Important: set to None if loading fails
            except Exception as e:
                logger.error(f"Error loading grayscale image {db_image.path}: {e}")
                grayscale_image = None # Important: set to None on error

        # Actual optimization logic for EDGE_PATH or POLYGON
        optimized_points_list: Optional[List[Dict[str, float]]] = None # Use float for points from optimizer

        if measurement_type_value == MeasurementTypeEnum.EDGE_PATH.value:
            control_points_objects = measurement_in.points
            if not control_points_objects or len(control_points_objects) < 2:
                 raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Edge path requires at least two control points.")
            control_points_tuples: List[Tuple[float, float]] = [(p.x, p.y) for p in control_points_objects]
            
            if is_edge_snap_mode:
                if grayscale_image is None:
                    logger.warning(f"Grayscale image not available for edge path optimization. Saving raw path.")
                    optimized_points_list = original_points_data 
                else:
                    logger.info("Optimizing edge path using Graph Search...")
                    enable_debug = settings.DEBUG_PATH_OPTIMIZATION
                    debug_dir = DEBUG_OPTIMIZATION_DIR if enable_debug else None
                    optimized_points_list = optimize_path_graph_search(
                        image_id=db_image.id, control_points=control_points_tuples,
                        grayscale_image=grayscale_image, debug_image_dir=debug_dir,
                        **optimization_kwargs
                    )
                    if optimized_points_list is None:
                        logger.error("Edge path optimization failed. Saving raw path.")
                        optimized_points_list = original_points_data
                measurement_data_to_create['points'] = optimized_points_list
                measurement_data_to_create['control_points'] = original_points_data
            else: # Standard edge_path (no snap)
                measurement_data_to_create['points'] = original_points_data
                measurement_data_to_create['control_points'] = None
            logger.info(f"Edge path processed. Mode: {measurement_in.tool_mode}. Points: {len(measurement_data_to_create['points'])}")

        elif measurement_type_value == MeasurementTypeEnum.DISTANCE.value and is_edge_snap_mode:
            control_points_objects = measurement_in.points
            if not control_points_objects or len(control_points_objects) != 2:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Distance measurement requires exactly two control points.")
            control_points_tuples: List[Tuple[float, float]] = [(p.x, p.y) for p in control_points_objects]

            if grayscale_image is None:
                logger.warning(f"Grayscale image not available for distance endpoint snapping. Saving raw points.")
                optimized_points_list = original_points_data
            else:
                logger.info("Snapping distance endpoints to edges...")
                snapped_points = snap_endpoints_to_edges(
                    image_id=db_image.id,
                    control_points=control_points_tuples,
                    grayscale_image=grayscale_image,
                    **optimization_kwargs
                )
                if snapped_points is None:
                    logger.error("Endpoint snapping failed. Saving raw points.")
                    optimized_points_list = original_points_data
                else:
                    optimized_points_list = [{'x': p[0], 'y': p[1]} for p in snapped_points]
            
            measurement_data_to_create['points'] = optimized_points_list
            measurement_data_to_create['control_points'] = original_points_data
            logger.info(f"Distance measurement processed. Mode: {measurement_in.tool_mode}. Points: {len(measurement_data_to_create['points'])}")

        elif measurement_type_value == MeasurementTypeEnum.POLYGON.value:
            vertices_objects = measurement_in.points
            if not vertices_objects or len(vertices_objects) < 3:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Polygon requires at least three vertices.")
            vertices_tuples: List[Tuple[float, float]] = [(p.x, p.y) for p in vertices_objects]

            if is_edge_snap_mode:
                if grayscale_image is None:
                    logger.warning(f"Grayscale image not available for polygon optimization. Saving raw polygon.")
                    optimized_points_list = original_points_data
                else:
                    logger.info("Optimizing polygon edges using Graph Search...")
                    enable_debug = settings.DEBUG_PATH_OPTIMIZATION
                    debug_dir = DEBUG_OPTIMIZATION_DIR if enable_debug else None
                    optimized_points_list = optimize_polygon_edges(
                        image_id=db_image.id, vertices=vertices_tuples,
                        grayscale_image=grayscale_image, debug_image_dir=debug_dir,
                        **optimization_kwargs
                    )
                    if optimized_points_list is None:
                        logger.error("Polygon edge optimization failed. Saving raw polygon.")
                        optimized_points_list = original_points_data
                measurement_data_to_create['points'] = optimized_points_list
                measurement_data_to_create['control_points'] = original_points_data
            else: # Standard polygon (no snap)
                measurement_data_to_create['points'] = original_points_data
                measurement_data_to_create['control_points'] = None
            logger.info(f"Polygon processed. Mode: {measurement_in.tool_mode}. Points: {len(measurement_data_to_create['points'])}")

    # --- Handle other measurement types (non-INTERVAL_REGION, non-EDGE_PATH, non-POLYGON) --- 
    else: # This will catch types like POINT, ANGLE, DISTANCE etc. 
         if measurement_in.measurement_type != MeasurementTypeEnum.INTERVAL_REGION: # Redundant check, but safe
            measurement_data_to_create['points'] = original_points_data
            measurement_data_to_create['control_points'] = None
            logger.info(f"Processing standard measurement type: {measurement_type_value}")

    # --- Create measurement in DB --- 
    try:
        db_measurement = crud_measurement.create_measurement(
            db=db,
            measurement_data=measurement_data_to_create,
            user_id=current_user.id
        )
        return db_measurement

    except Exception as e:
        logger.error(f"Error creating measurement in DB: {e}")
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Could not save measurement: {e}")

@router.get("/image/{image_id}", response_model=List[Measurement])
def read_measurements_for_image(
    image_id: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_active_user)
):
    """Retrieves all measurements for a specific image owned by the current user."""
    measurements = crud_measurement.get_measurements_for_image(db=db, image_id=image_id, user_id=current_user.id)
    return measurements

@router.get("/{measurement_id}", response_model=Measurement)
def read_measurement(
    measurement_id: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_active_user)
):
    """Retrieves a specific measurement the user has permission to access."""
    # For reads, we'll use the same permission logic as for modifications for consistency
    db_measurement = crud_measurement.can_modify_measurement(db, measurement_id=measurement_id, user_id=current_user.id)
    if db_measurement is None:
        raise HTTPException(status_code=404, detail="Measurement not found or you don't have permission to access it")
    return db_measurement

@router.put("/{measurement_id}", response_model=Measurement)
def update_measurement_endpoint(
    measurement_id: str,
    measurement: MeasurementUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_active_user)
):
    """Updates a specific measurement if the user has permission to modify it."""
    # Validate label_class_id if provided
    if measurement.label_class_id:
        label_class = crud_label_class.get(db, id=measurement.label_class_id, user_id=current_user.id)
        if not label_class:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid label_class_id")

    updated_measurement = crud_measurement.update_measurement(db, measurement_id=measurement_id, measurement=measurement, user_id=current_user.id)
    if updated_measurement is None:
        raise HTTPException(status_code=404, detail="Measurement not found or you don't have permission to modify it")
    return updated_measurement

@router.delete("/batch", response_model=MeasurementBatchDeleteResponse)
def delete_measurements_batch(
    *, 
    db: Session = Depends(get_db),
    request_body: MeasurementBatchDeleteRequest,
    current_user: models.User = Depends(get_current_active_user)
):
    """
    Delete multiple measurements by their IDs.
    Raises 404 if no matching measurements are found for the user.
    """
    logger.debug(f"--- DELETE /measurements/batch --- User ID: {current_user.id}, User ID type: {type(current_user.id)}")
    logger.debug(f"--- DELETE /measurements/batch --- Request Body: {request_body}")
    logger.debug(f"--- DELETE /measurements/batch --- measurement_ids: {request_body.measurement_ids}, Type: {type(request_body.measurement_ids)}")
    
    # Validate IDs format
    if not request_body.measurement_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No measurement IDs provided for deletion"
        )
    
    # Ensure all IDs are strings (convert UUIDs if needed)
    measurement_ids = [str(id) for id in request_body.measurement_ids]
    logger.debug(f"--- DELETE /measurements/batch --- Processed IDs: {measurement_ids}")
    
    try:
        deleted_count, actual_deleted_ids = crud_measurement.batch_delete_measurements_by_ids(
            db=db, measurement_ids=measurement_ids, user_id=current_user.id
        )
        logger.debug(f"--- DELETE /measurements/batch --- CRUD reported {deleted_count} deletions. IDs: {actual_deleted_ids}") 
        
        if deleted_count == 0 and not actual_deleted_ids: 
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, 
                detail="No matching measurements found for the provided IDs and current user, or no permission to delete."
            )
        
        logger.debug(f"--- DEBUG: actual_deleted_ids before response: {actual_deleted_ids}, type: {type(actual_deleted_ids)}")
        response_obj = MeasurementBatchDeleteResponse(
            deleted_ids=list(actual_deleted_ids),
            deleted_count=deleted_count, 
            detail=f"Successfully deleted {deleted_count} measurement(s)."
        )
        logger.debug(f"--- DEBUG: response_obj dictionary: {response_obj.model_dump()}")
        logger.debug(f"--- DEBUG: response_obj to be returned: {response_obj.model_dump_json(indent=2)}")
        return response_obj
    except HTTPException as http_exc:
        logger.debug(f"--- DELETE /measurements/batch --- HTTP Exception: {http_exc.detail}")
        raise http_exc
    except Exception as e:
        logger.error(f"--- DELETE /measurements/batch --- Unexpected Error: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to delete measurements: {e}")

@router.delete("/{measurement_id}", response_model=MeasurementDeleteResponse)
def delete_measurement_endpoint(
    measurement_id: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_active_user)
):
    """Deletes a specific measurement if the user has permission to modify it.
    Returns a list of all measurement IDs that were deleted (including dependents).
    """
    delete_result = crud_measurement.delete_measurement(db, measurement_id=measurement_id, user_id=current_user.id)
    
    if delete_result is None:
        raise HTTPException(status_code=404, detail="Measurement not found or you don't have permission to delete it")
    
    _ , deleted_ids_list = delete_result # Unpack the tuple

    return MeasurementDeleteResponse(
        deleted_ids=deleted_ids_list,
        message=f"Successfully deleted measurement(s): {', '.join(deleted_ids_list)}"
    )

@router.put("/image/{image_id}/batch", response_model=MeasurementBatchUpdateResponse)
def batch_update_measurements_endpoint(
    image_id: str,
    request_data: MeasurementBatchUpdateRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_active_user)
):
    """Updates multiple measurements for a specific image owned by the current user."""
    try:
        result = crud_measurement.batch_update_measurements(
            db=db, 
            image_id=image_id, 
            updates=request_data.updates, 
            user_id=current_user.id
        )
        return MeasurementBatchUpdateResponse(**result)
    except HTTPException as http_exc:
        raise http_exc
    except Exception as e:
        logger.error(f"Error during batch measurement update endpoint processing: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"An unexpected error occurred during batch update: {e}"
        )

@router.post(
    "/image/{image_id}/calculate_interval_distances", 
    response_model=List[Measurement],
    status_code=status.HTTP_201_CREATED,
    tags=["measurements"]
)
async def create_interval_distance_measurements(
    image_id: str = Path(..., title="The UUID of the image to process"),
    calc_input: processing_schema.IntervalCalculationRequest = Body(...),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_active_user)
):
    """
    Calculate horizontal or vertical distances between two measurements at regular intervals.

    - **image_id**: ID of the target image.
    - **measurement_ids**: List containing exactly two measurement IDs.
    - **direction**: 'horizontal' or 'vertical'.
    - **interval_value**: Spacing between measurements (in image units or pixels).
    - **label_prefix**: Optional prefix for generated measurement labels.

    Returns a list of the newly created distance measurements.
    """
    # Verify image exists and user has access to it
    db_image = crud_image.get_accessible_image_by_id(db, image_id=image_id, user_id=current_user.id)
    if not db_image:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Image {image_id} not found or user does not have access")
        
    try:
        result = await measurement_processing_service.calculate_interval_distances(
            db=db, 
            image_id=image_id, 
            owner_id=current_user.id, 
            calc_input=calc_input
        )
        return result
    except HTTPException as exc:
        # Re-raise HTTP exceptions from the service layer
        raise exc
    except Exception as e:
        # Catch unexpected errors from the service layer
        logger.error(f"Unexpected error in interval distance endpoint: {e}")
        raise HTTPException(status_code=500, detail="Internal server error during interval distance calculation.")

@router.post("/batch", response_model=List[Measurement])
def create_measurements_batch(
    *, 
    db: Session = Depends(get_db),
    measurements_in: List[MeasurementCreate] = Body(...),
    current_user: models.User = Depends(get_current_active_user)
):
    """
    Create multiple measurements in batch.
    """
    logger.debug(f"--- POST /measurements/batch --- User: {current_user.id}, Received Count: {len(measurements_in)}") # Add logging
    if not measurements_in:
        raise HTTPException(status_code=400, detail="No measurement data provided")
    
    # Log the first item received for inspection
    if measurements_in:
      logger.debug(f"--- POST /measurements/batch --- First item data: {measurements_in[0].model_dump()}")
        
    try:
        created_measurements = crud_measurement.create_multi(
            db=db, objs_in=measurements_in, owner_id=current_user.id
        )
        logger.debug(f"--- POST /measurements/batch --- CRUD created {len(created_measurements)} measurements.") # Add logging
        return created_measurements
    except Exception as e:
        # Log the specific exception
        logger.error(f"--- POST /measurements/batch --- ERROR during create_multi: {e}")
        logger.error(traceback.format_exc())
        raise HTTPException(status_code=500, detail=f"Failed to create measurements: {e}") 

@router.post("/interval-calc/{image_id}", response_model=List[Measurement])
def calculate_interval_points(
    image_id: str,
    request: processing_schema.IntervalCalculationRequest = Body(...),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_active_user)
):
    # ... existing interval calculation implementation ...
    pass

@router.post("/folder", response_model=FolderMeasurementDataSchema, summary="Get Aggregated Measurements for Images in a Folder")
def get_folder_measurements(
    request: FolderMeasurementsRequest = Body(...),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_active_user)
):
    try:
        logger.info(f"[FOLDER ENDPOINT] Hit /api/measurements/folder with user={current_user.id}, image_ids={request.image_ids}")
        logger.debug(f"Received request for folder measurements for {len(request.image_ids)} images:")
        if not request.image_ids:
            return FolderMeasurementDataSchema(columns=[], rows=[], summary={}, column_units={})

        db_measurements = crud_measurement.get_measurements_for_image_ids(
            db=db, image_ids=request.image_ids, user_id=current_user.id
        )
        logger.debug(f"db_measurements: {db_measurements}")
        db_images = crud_image.get_images_by_ids(
            db=db, image_ids=request.image_ids, user_id=current_user.id
        )
        logger.debug(f"db_images: {db_images}")
        if not db_images:
            raise HTTPException(status_code=404, detail="No matching images found for the provided IDs and user.")

        image_name_map = {img.id: (img.original_filename or img.filename) for img in db_images}
        logger.debug(f"image_name_map: {image_name_map}")
        valid_image_ids = set(image_name_map.keys())
        if not valid_image_ids:
             return FolderMeasurementDataSchema(columns=[], rows=[], summary={}, column_units={})

        all_columns: Set[str] = set()
        column_units: Dict[str, str] = {}  # Track units for each column
        results_by_image: Dict[str, Dict[str, Any]] = { 
            img_id: {"imageId": img_id, "imageName": image_name_map[img_id]} 
            for img_id in valid_image_ids 
        }
        logger.debug(f"results_by_image (init): {results_by_image}")
        
        def get_col_name(m: models.Measurement) -> str:
            return m.label if m.label else m.measurement_type.value
        
        # Track measurement count per unit to find most common unit
        unit_counts: Dict[str, int] = {}
        
        # Track measurements by column name for unit conversion
        measurements_by_column: Dict[str, List[Tuple[str, models.Measurement]]] = {}
        
        # First pass: group by column and count units
        for m in db_measurements:
            if m.image_id not in valid_image_ids: 
                continue
                
            col_name = get_col_name(m)
            all_columns.add(col_name)
            
            # Group measurements by column name
            if col_name not in measurements_by_column:
                measurements_by_column[col_name] = []
            measurements_by_column[col_name].append((m.image_id, m))
            
            # Count occurrences of each unit
            if m.unit and isinstance(m.value, (int, float)):
                unit_counts[m.unit] = unit_counts.get(m.unit, 0) + 1
        
        # Find the most common unit for each column
        column_common_units: Dict[str, str] = {}
        for col_name, measurements in measurements_by_column.items():
            col_unit_counts = {}
            for _, m in measurements:
                if m.unit and isinstance(m.value, (int, float)):
                    col_unit_counts[m.unit] = col_unit_counts.get(m.unit, 0) + 1
            
            # Find most common unit for this column
            most_common_unit = "px"  # Default
            max_count = 0
            for unit, count in col_unit_counts.items():
                if count > max_count:
                    max_count = count
                    most_common_unit = unit
            
            column_common_units[col_name] = most_common_unit
            column_units[col_name] = most_common_unit
        
        logger.debug(f"Column common units: {column_common_units}")
        
        # Unit conversion factors (simplified)
        unit_conversion_factors = {
            # Length conversions (to mm)
            "mm": 1.0,
            "cm": 10.0,
            "m": 1000.0,
            "μm": 0.001,
            "nm": 0.000001,
            "px": 1.0,  # No conversion for pixels
            # Add more as needed
        }
        
        # Second pass: process measurements with unit conversion
        for col_name, measurements in measurements_by_column.items():
            target_unit = column_common_units.get(col_name, "px")
            
            for img_id, m in measurements:
                # Convert value if needed
                value_to_store = m.value
                if isinstance(value_to_store, (int, float)) and m.unit and m.unit != target_unit:
                    try:
                        # Convert value to target unit if units are different
                        if m.unit in unit_conversion_factors and target_unit in unit_conversion_factors:
                            # Convert to target unit
                            factor = unit_conversion_factors[m.unit] / unit_conversion_factors[target_unit]
                            value_to_store = value_to_store * factor
                            logger.debug(f"Converted {m.value} {m.unit} to {value_to_store} {target_unit}")
                    except Exception as e:
                        logger.error(f"Error converting units: {e}")
                        # Keep original value if conversion fails
                        value_to_store = m.value
                
                results_by_image[img_id][col_name] = value_to_store
        
        logger.debug(f"Most common units by column: {column_common_units}")
        logger.debug(f"Column units for response: {column_units}")
        logger.debug(f"results_by_image (after measurements): {results_by_image}")

        sorted_columns = sorted(list(all_columns))
        logger.debug(f"sorted_columns: {sorted_columns}")

        formatted_rows: List[Dict[str, Any]] = []
        for img_id in valid_image_ids:
            row_data = results_by_image[img_id]
            for col in sorted_columns:
                if col not in row_data:
                    row_data[col] = None
            formatted_rows.append(row_data)
        logger.debug(f"formatted_rows: {formatted_rows}")
        
        formatted_rows.sort(key=lambda r: r.get('imageName', ''))
        logger.debug(f"formatted_rows (sorted): {formatted_rows}")

        summaries: Dict[str, FolderMeasurementSummaryStatsSchema] = {}
        for col in sorted_columns:
            col_values = [
                results_by_image[img_id].get(col)
                for img_id in valid_image_ids
                if isinstance(results_by_image[img_id].get(col), (int, float))
            ]
            count = len(col_values)
            if count > 0:
                mean = statistics.mean(col_values)
                median = statistics.median(col_values)
                minimum = min(col_values)
                maximum = max(col_values)
                stddev = statistics.stdev(col_values) if count > 1 else 0.0 
                summaries[col] = FolderMeasurementSummaryStatsSchema(
                    mean=mean,
                    median=median,
                    stdDev=stddev,
                    min=minimum,
                    max=maximum,
                    count=count
                )
            else:
                summaries[col] = FolderMeasurementSummaryStatsSchema(count=0)
        logger.debug(f"summaries: {summaries}")

        response_data = FolderMeasurementDataSchema(
            columns=sorted_columns,
            rows=formatted_rows, 
            summary=summaries,
            column_units=column_units  # Add the units to the response
        )
        logger.debug(f"response_data: {response_data}")
        return response_data
    except Exception as e:
        logger.error(f"Error in get_folder_measurements: {e}")
        logger.error(traceback.format_exc())
        raise HTTPException(status_code=500, detail="Database error fetching data.")

# +++ NEW ENDPOINT FOR DYNAMIC OPTIMIZATION +++
@router.put("/{measurement_id}/optimize", response_model=Measurement)
def optimize_measurement_endpoint(
    measurement_id: str,
    # Use the new schema for the request body
    request_data: MeasurementOptimizeRequest = Body(...),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_active_user)
):
    """
    Re-optimizes an existing measurement created with the 'edge_path' tool mode.
    Requires the user to provide the new control points.
    Accepts optional graph_params to override default optimization settings.
    """
    logger.info(f"[Optimize Measurement] Endpoint hit for measurement_id: {measurement_id}")
    
    # +++ Add Logging to check the validated type +++
    logger.info(f"[Optimize Measurement] Validated request_data type: {type(request_data)}")
    logger.info(f"[Optimize Measurement] Validated request_data content: {request_data.model_dump()}")
    # +++ End Logging +++
    
    try:
        # Determine debug directory based on settings
        enable_debug = settings.DEBUG_PATH_OPTIMIZATION # Assume this setting exists
        debug_dir = DEBUG_OPTIMIZATION_DIR if enable_debug else None
        logger.info(f"[Optimize Measurement] Debug mode: {enable_debug}, Debug dir: {debug_dir}")

        # Extract control points and graph params from the request data
        updated_control_points = request_data.control_points
        graph_params = request_data.graph_params.model_dump(exclude_unset=True) if request_data.graph_params else {}
        logger.info(f"[Optimize Measurement] Extracted graph_params: {graph_params}")

        # Call the actual service function, passing graph_params and debug_dir
        optimized_measurement = measurement_processing_service.reoptimize_measurement(
            db=db, 
            measurement_id=measurement_id, 
            user=current_user, 
            updated_control_points=updated_control_points,
            graph_params=graph_params, 
            debug_image_dir=debug_dir # <<< Pass conditional debug dir
        )
        return optimized_measurement

    except HTTPException as http_exc:
        # Re-raise known HTTP exceptions (like 404, 403, 400 from service)
        raise http_exc
    except Exception as e:
        logger.error(f"Error during measurement optimization for {measurement_id}: {e}", exc_info=True)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Failed to optimize measurement: {e}")

@router.put("/{measurement_id}/recalculate_interval_region", response_model=Measurement)
async def recalculate_interval_region_endpoint(
    measurement_id: str = Path(..., description="The ID of the interval region measurement to recalculate."),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_active_user)
):
    """
    Recalculates an existing interval region measurement.
    It uses the `figure_metadata` stored within the measurement to perform the recalculation.
    """
    logger.info(f"[Recalculate Interval Region] Endpoint hit for measurement_id: {measurement_id}")
    logger.info(f"[Recalculate Interval Region] Current user type: {type(current_user)}, ID: {current_user.id}")

    # 1. Fetch the existing measurement and verify permissions
    # db_measurement = crud_measurement.get_measurement_for_user_or_shared(db, measurement_id=measurement_id, user_id=current_user.id)
    db_measurement = crud_measurement.can_modify_measurement(db, measurement_id=measurement_id, user_id=current_user.id)
    if not db_measurement:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Measurement not found or user does not have access")
    
    logger.info(f"[Recalculate Interval Region] Fetched db_measurement.id: {db_measurement.id}, type: {db_measurement.measurement_type}, type of type: {type(db_measurement.measurement_type)}")

    # 2. Verify it's an interval_region type
    if db_measurement.measurement_type != MeasurementTypeEnum.INTERVAL_REGION.value:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Measurement is not an interval region type.")

    # 3. Extract source IDs and interval parameters from figure_metadata
    if not db_measurement.figure_metadata:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="figure_metadata is missing from the interval region measurement.")

    source_id1 = db_measurement.figure_metadata.get('source_measurement_id1')
    source_id2 = db_measurement.figure_metadata.get('source_measurement_id2')
    interval_params = db_measurement.figure_metadata.get('interval_parameters')

    if not all([source_id1, source_id2, interval_params]):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing source_measurement_id1, source_measurement_id2, or interval_parameters in figure_metadata.")
    
    direction = interval_params.get('direction')
    interval_value = interval_params.get('interval_value')
    # interval_unit_from_meta = interval_params.get('interval_unit') # User-specified unit for the value

    if not all([direction, isinstance(interval_value, (int, float))]):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing or invalid direction or interval_value in interval_parameters.")

    # 4. Fetch the parent image for calibration data
    db_image = crud_image.get_accessible_image_by_id(db, image_id=db_measurement.image_id, user_id=current_user.id)
    if not db_image:
        # This should ideally not happen if the measurement exists and has an image_id
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Parent image not found or user does not have access")

    # 5. Prepare input for the service function
    service_calc_input = processing_schema.IntervalCalculationRequest(
        measurement_ids=[source_id1, source_id2],
        direction=direction,
        interval_value=float(interval_value),
        label_prefix="IntervalRegionRecalc" # Placeholder, not used for final label
    )
    logger.info(f"[Recalculate Interval Region] Service calc input: {service_calc_input}")

    # 6. Call the Backend Interval Calculation Service
    try:
        recalculated_data = await measurement_processing_service.calculate_interval_distances(
            db=db,
            image_id=db_image.id,
            owner_id=current_user.id,
            calc_input=service_calc_input
        )
    except HTTPException as http_exc:
        logger.error(f"Service error during interval region recalculation: {http_exc.detail}")
        raise http_exc
    except Exception as e:
        logger.error(f"Unexpected error during interval region recalculation: {e}", exc_info=True)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Error recalculating interval region data.")
    
    logger.info(f"[Recalculate Interval Region] Recalculated data type: {type(recalculated_data)}, data: {recalculated_data}")

    # 7. Prepare data for updating the measurement
    # The `points` in Measurement schema are List[Point], and Point is a Pydantic model.
    # `recalculated_data.polygon_points` is List[Dict[str, float]]
    # We need to convert List[Dict[str, float]] to List[Point]
    updated_points_pydantic = [Point(**p) for p in recalculated_data.polygon_points]

    measurement_update_data = MeasurementUpdate(
        image_id=db_measurement.image_id,
        points=updated_points_pydantic,
        value=recalculated_data.average_distance,
        unit=recalculated_data.unit
        # figure_metadata remains unchanged as it holds the source and parameters for recalculation
        # Other fields like label, color, etc., also remain unchanged unless specified.
    )
    logger.info(f"[Recalculate Interval Region] Measurement update data: {measurement_update_data.model_dump_json(indent=2)}")
    
    # 8. Update the measurement in the database
    try:
        updated_db_measurement = crud_measurement.update_measurement(
            db=db,
            measurement_id=measurement_id,
            measurement=measurement_update_data, # Pass the Pydantic model
            user_id=current_user.id
        )
        if updated_db_measurement is None:
            # This might happen if the measurement was deleted between the initial fetch and now,
            # or if update_measurement itself has an issue not raising an exception.
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Failed to update measurement, it might no longer exist or update failed.")
        logger.info(f"Interval region {measurement_id} recalculated and updated successfully.")
        return updated_db_measurement
    except HTTPException as http_exc:
        # Re-raise if it's already an HTTPException (e.g., from crud_measurement if it raises one)
        raise http_exc
    except Exception as e:
        logger.error(f"Database error updating recalculated interval region {measurement_id}: {e}", exc_info=True)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Could not save recalculated measurement data.")

@router.get("/test_batch_delete_response", response_model=MeasurementBatchDeleteResponse)
async def test_batch_delete_response_endpoint():
    test_ids = ["test_id_1", "test_id_2", "test_id_3"]
    test_count = len(test_ids)
    test_detail = "This is a test response for batch delete."
    
    response_obj = MeasurementBatchDeleteResponse(
        deleted_ids=test_ids,
        deleted_count=test_count,
        detail=test_detail
    )
    logger.debug(f"--- TEST ENDPOINT: actual_deleted_ids: {test_ids}")
    logger.debug(f"--- TEST ENDPOINT: response_obj created: {response_obj}")
    logger.debug(f"--- TEST ENDPOINT: response_obj.model_dump(): {response_obj.model_dump()}")
    logger.debug(f"--- TEST ENDPOINT: response_obj.model_dump_json(): {response_obj.model_dump_json(indent=2)}")
    return response_obj


@router.get(
    "/images/{image_id}/measurements/{measurement_id}/plot/contour",
    response_model=ContourProfileResponse,
    summary="Get X/Y contour plot data for a path or polygon measurement",
    status_code=status.HTTP_200_OK,
    tags=["measurements", "plots"] 
)
async def read_measurement_contour_plot(
    response: Response,
    image_id: str = Path(..., description="The ID of the image the measurement belongs to."),
    measurement_id: str = Path(..., description="The ID of the measurement to plot."),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_active_user),
    if_none_match: str | None = Header(default=None, alias="If-None-Match")
):
    """
    Retrieves the X/Y contour data for a specific PATH or POLYGON measurement.
    The points are returned in their original pixel coordinates.
    Axis units are provided based on image scale calibration, if available.
    """
    logger.info(f"[Contour Plot] Request for image_id: {image_id}, measurement_id: {measurement_id}")
    try:
        # Build/Check ETag before heavy work
        db_image = crud_image.get_accessible_image_by_id(db, image_id=image_id, user_id=current_user.id)
        if not db_image:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image not found or user does not have access.")
        db_measurement = crud_measurement.get_measurement(db, measurement_id=measurement_id, user_id=current_user.id)
        if not db_measurement or db_measurement.image_id != image_id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Measurement not found or not part of the image.")

        etag = build_measurement_profile_etag(
            profile_type="contour",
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
            return Response(status_code=status.HTTP_304_NOT_MODIFIED, headers={"ETag": etag, "Cache-Control": "private, max-age=600, stale-while-revalidate=60", "Vary": "Authorization, If-None-Match"})

        contour_data = await get_contour_profile(
            db=db,
            image_id=image_id,
            measurement_id=measurement_id,
            current_user=current_user
        )
        # The service function get_contour_profile already handles cases where data might not be found
        # by raising HTTPException(status_code=404, ...), so an explicit check here for `not contour_data`
        # might be redundant if the service strictly adheres to raising exceptions.
        # However, it doesn't hurt as a safeguard if the service might return None in some future scenario.
        if not contour_data: 
             # This case should ideally be covered by exceptions in the service layer.
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Contour plot data not found or measurement type not supported.")
        if response is not None:
            response.headers["ETag"] = etag
            response.headers["Cache-Control"] = "private, max-age=600, stale-while-revalidate=60"
            response.headers["Vary"] = "Authorization, If-None-Match"
        return contour_data
    except HTTPException as http_exc:
        # Re-raise HTTPExceptions directly (e.g., 400, 404, 403 from service)
        logger.error(f"[Contour Plot] HTTPException for image_id: {image_id}, measurement_id: {measurement_id}. Detail: {http_exc.detail}")
        raise http_exc
    except Exception as e:
        logger.error(f"[Contour Plot] Unexpected error for image_id: {image_id}, measurement_id: {measurement_id}. Error: {e}", exc_info=True)
        # Log the full traceback for unexpected errors
        # import traceback
        # traceback.print_exc() 
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="An unexpected error occurred while processing the contour plot request."
        )

@router.post("/{measurement_id}/convert-to-edge-polygon", response_model=Measurement)
def convert_polygon_to_edge_polygon(
    measurement_id: str = Path(..., description="The ID of the polygon measurement to convert."),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_active_user)
):
    """
    Converts a regular polygon measurement to an edge-snapped polygon.
    The polygon's vertices are snapped to the nearest detected edges on the image.
    The measurement_type will be changed to EDGE_POLYGON.
    """
    logger.info(f"[Convert to Edge Polygon] Endpoint hit for measurement_id: {measurement_id} by user {current_user.id}")
    try:
        updated_measurement = polygon_conversion_service.snap_polygon_to_edges(
            db=db,
            measurement_id=measurement_id,
            user=current_user
        )
        return updated_measurement
    except HTTPException as http_exc:
        # Re-raise known HTTP exceptions from the service (e.g., 400, 404, 500)
        logger.error(f"[Convert to Edge Polygon] HTTPException for {measurement_id}: {http_exc.detail}")
        raise http_exc
    except Exception as e:
        logger.error(f"[Convert to Edge Polygon] Unexpected error for {measurement_id}: {e}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"An unexpected error occurred while converting polygon to edge polygon: {str(e)}"
        )

@router.put("/{measurement_id}/resnap", response_model=Measurement)
def resnap_measurement_endpoint(
    measurement_id: str,
    request_data: MeasurementOptimizeRequest = Body(...),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_active_user)
):
    """
    Re-snaps an existing distance measurement with edge snapping enabled.
    """
    logger.info(f"[Resnap Measurement] Endpoint hit for measurement_id: {measurement_id}")
    
    try:
        logger.info(f"[Resnap Measurement] tool_parameters received: {request_data.tool_parameters}")
        logger.info(f"[Resnap Measurement] points_to_resnap received: {request_data.points_to_resnap}")
        resnapped_measurement = measurement_processing_service.resnap_measurement(
            db=db, 
            measurement_id=measurement_id, 
            user=current_user, 
            updated_control_points=request_data.control_points,
            points_to_resnap=request_data.points_to_resnap,
            graph_params=request_data.graph_params.model_dump(exclude_unset=True) if request_data.graph_params else {},
            tool_parameters=request_data.tool_parameters or {}
        )
        return resnapped_measurement

    except HTTPException as http_exc:
        raise http_exc
    except Exception as e:
        logger.error(f"Error during measurement resnapping for {measurement_id}: {e}", exc_info=True)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Failed to resnap measurement: {e}")
