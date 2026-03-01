from fastapi import APIRouter, UploadFile, File, HTTPException, Depends, Form, Query, status, Body
from fastapi.responses import JSONResponse, FileResponse, Response
from typing import List, Optional, Dict, Any
import os
from sqlalchemy.orm import Session
# Pydantic models are now defined in image_schema
# from pydantic import BaseModel, Field 

from app.core.config import get_settings

# Corrected Imports:
from app.services.image_service import (
    list_images,
    get_image,
)
from app.services.storage.upload_handler import UploadHandler
from app.services.image_service import apply_measurement_overlays
from app.crud.crud_measurement import get_measurements_for_image
from app.db.database import get_db
from app.services.auth import get_current_active_user
from app.db import models
from app.schemas import image as image_schema
from app.crud import crud_image
# --- Add imports for metadata ---
from app.crud import crud_image_metadata
from app.schemas import image_metadata as image_metadata_schema
# ---------------------------------
# Import the new services
from app.services.image_service import hard_delete_image
from app.services.analysis_service import AnalysisService 
from app.schemas import measurement as measurement_schema
from app.services.storage.file_manager import FileManager
from app.services.storage.thumbnail import ThumbnailGenerator
import logging
from app.utils.path_utils import normalize_relative_path
from app.services.task_queue.tasks import extract_metadata_task

router = APIRouter()
settings = get_settings()
logger = logging.getLogger(__name__)

# Model definitions moved to backend/app/schemas/image.py

@router.post("/images/upload", status_code=status.HTTP_201_CREATED)
async def upload_images(
    files: List[UploadFile] = File(..., description="The image files to upload."),
    file_paths: str = Form("", description="JSON string of relative paths for each file, indexed by filename"),
    detect_scale: bool = Form(True, description="Whether to attempt scale detection"),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_active_user)
):
    """
    Upload one or MULTIPLE image files with individual relative paths.
    Uses the new UploadHandler for processing.
    Scale detection (if enabled) is performed once at the end for all images.
    
    Returns:
        List of results for each uploaded file
    """
    logger.info(f"---> Processing upload for {len(files)} files for user {current_user.id} using UploadHandler")
    
    # Parse the file paths JSON
    file_paths_dict = {}
    if file_paths:
        try:
            import json
            file_paths_dict = json.loads(file_paths)
            logger.debug(f"[UPLOAD DEBUG] Parsed file paths from frontend: {file_paths_dict}")
        except Exception as e:
            logger.error(f"Error parsing file paths JSON: {e}")
    else:
        logger.debug(f"[UPLOAD DEBUG] No file_paths provided in request")
    
    batch_results = []
    uploaded_images = [] # Store results from UploadHandler
    
    # Instantiate UploadHandler
    upload_handler = UploadHandler(db=db)

    # First, upload all files using UploadHandler
    for file in files:
        # CRITICAL FIX: Handle unique file keys from frontend
        # Frontend now sends files with keys like "0_image.jpg", "1_image.jpg" etc.
        # We need to extract the original filename and get the correct relative path
        
        file_key = file.filename if file.filename is not None else ""
        
        # Extract original filename from the unique key (format: "index_originalname")
        if "_" in file_key:
            # Split only on the first underscore to handle filenames that contain underscores
            parts = file_key.split("_", 1)
            if len(parts) == 2:
                original_filename_for_response = parts[1]  # Everything after first underscore
            else:
                original_filename_for_response = file_key  # Fallback
        else:
            original_filename_for_response = file_key  # No underscore, use as-is
        
        # Use the full file key to look up the relative path
        relative_path_for_file = file_paths_dict.get(file_key, "")
        
        # CRITICAL: Normalize the relative path to ensure consistent format
        normalized_relative_path = normalize_relative_path(relative_path_for_file)

        logger.debug(f"[UPLOAD DEBUG] Processing file with key: {file_key}")
        logger.debug(f"[UPLOAD DEBUG]   Original filename: '{original_filename_for_response}'")
        logger.debug(f"[UPLOAD DEBUG]   Raw relative path from frontend: '{relative_path_for_file}'")
        logger.debug(f"[UPLOAD DEBUG]   Normalized relative path: '{normalized_relative_path}'")

        upload_result = {
            "filename": original_filename_for_response, # For the response payload
            "relative_path": normalized_relative_path,    # Use normalized path for response
            "status_code": None,
            "detail": None,
            "data": None
        }
        
        try:
            # Check if the original filename is empty
            if not original_filename_for_response: 
                logger.error(f"ERROR: File with empty original filename. File key: {file_key}. Content-type: {file.content_type}. Attempted relative path from map: '{relative_path_for_file}'")
                upload_result["status_code"] = status.HTTP_400_BAD_REQUEST
                upload_result["detail"] = "File upload failed: Filename cannot be empty."
                batch_results.append(upload_result)
                continue # Skip processing for this file

            if not file.content_type or not file.content_type.startswith("image/"):
                logger.error(f"ERROR: Invalid content type: {file.content_type} for file {original_filename_for_response}")
                upload_result["status_code"] = status.HTTP_400_BAD_REQUEST
                upload_result["detail"] = "File must be an image"
                batch_results.append(upload_result)
                continue
            
            # Create a new UploadFile-like object with the original filename for processing
            # We need to preserve the original filename for the UploadHandler
            file.filename = original_filename_for_response
            
            # Use the new UploadHandler
            processed_data = await upload_handler.handle_upload(
                file=file,
                user_id=str(current_user.id),
                relative_path=normalized_relative_path
            )
            
            upload_result["status_code"] = status.HTTP_201_CREATED
            upload_result["detail"] = "Upload successful"
            upload_result["data"] = processed_data
            
            # --- Trigger background metadata extraction ---
            if processed_data and processed_data.get("id"):
                try:
                    image_id = str(processed_data["id"])
                    user_id = str(current_user.id)
                    extract_metadata_task.delay(image_id, user_id)
                    logger.info(f"Dispatched metadata extraction task for image {image_id}")
                except Exception as e:
                    # Log the error but don't fail the upload process
                    logger.error(f"Failed to dispatch metadata extraction task for image {processed_data.get('id')}: {e}", exc_info=True)
            # ---------------------------------------------
            
            # Keep track of image for scale detection later
            # handle_upload returns the created image metadata directly
            uploaded_images.append(processed_data)
            
        except ValueError as ve:
            # Catch specific errors from UploadHandler or validation
            logger.error(f"ERROR: ValueError caught for file {file.filename}: {ve}")
            upload_result["status_code"] = status.HTTP_400_BAD_REQUEST
            upload_result["detail"] = str(ve)
        except Exception as e:
            logger.error(f"ERROR: Generic Exception caught for file {file.filename}: {e}")
            upload_result["status_code"] = status.HTTP_500_INTERNAL_SERVER_ERROR
            upload_result["detail"] = f"An internal error occurred during upload: {str(e)}"
        
        batch_results.append(upload_result)
    
    # Then, if requested, run scale detection
    if detect_scale and uploaded_images:
        try:
            logger.info(f"Running batch scale detection for {len(uploaded_images)} images using AnalysisService")
            # Instantiate and use the new AnalysisService
            analysis_service = AnalysisService(db=db)
            await analysis_service.detect_scale_for_batch(uploaded_images, str(current_user.id))
            
            # Update the image data in results with scale info (if any)
            for image_info in uploaded_images:
                image_id = image_info["id"]
                updated_image = await get_image(image_id, db, str(current_user.id)) 
                for result in batch_results:
                    if result.get("data") and result["data"]["id"] == image_id:
                        result["data"] = updated_image
                        break
        except Exception as e:
            logger.warning(f"WARNING: Error during batch scale detection: {e}")
            # Continue despite scale detection errors
            pass
    
    return {"results": batch_results}

@router.get("/images")
async def get_images(
    relative_path: Optional[str] = Query(None, description="Filter images by their relative folder path."),
    db: Session = Depends(get_db), 
    current_user: models.User = Depends(get_current_active_user)
):
    """
    List all uploaded images for the currently logged-in user.
    Optionally filters images by relative_path.
    Returns a list of image metadata.
    """
    try:
        images = await list_images(db, current_user.id, relative_path)
        return {"images": images}
    except Exception as e:
        logger.error(f"Error listing images: {e}")
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="An internal error occurred while listing images.")

@router.get("/images/{image_id}", response_model=image_schema.Image)
async def read_image_metadata(
    image_id: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_active_user)
):
    """Retrieve metadata for a single image by its ID."""
    image_data = await get_image(image_id=image_id, db=db, user_id=str(current_user.id))
    if not image_data:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image not found or user does not have access")
    # The get_image service already returns a dict. Pydantic will validate it against image_schema.Image.
    # Ensure all fields required by image_schema.Image are present in image_data or handled (e.g. defaults, Optionals)
    return image_data

@router.get("/images/{image_id}/metadata", response_model=List[image_metadata_schema.ImageMetadata])
async def read_image_metadata_endpoint(
    image_id: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_active_user)
):
    """
    Retrieve all metadata for a single image by its ID.
    Ensures that the user has access to the image before returning metadata.
    """
    # The CRUD function already checks for user access, so we can call it directly.
    metadata = crud_image_metadata.get_metadata_by_image_id(
        db=db, 
        image_id=image_id, 
        user_id=str(current_user.id)
    )
    # The `response_model` will handle the serialization of the list of ORM objects.
    # Note: an empty list is a valid response if the user has access but there's no metadata.
    # If the user does *not* have access, the CRUD function returns an empty list, which is secure.
    return metadata


@router.post("/images/delete", status_code=status.HTTP_200_OK)
async def remove_images(
    delete_request: image_schema.ImageDelete,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_active_user)
):
    """
    Delete one or more images (hard delete) owned by the current user.
    Accepts a list of image IDs in the request body.
    Returns a summary of the deletion results.
    """
    deleted_count = 0
    failed_ids = []
    
    logger.info(f"Delete request for user {current_user.id}: IDs {delete_request.image_ids}")
    
    for image_id_uuid in delete_request.image_ids:
        image_id = str(image_id_uuid)
        try:
            # Use the new service function
            success = await hard_delete_image(image_id, db, str(current_user.id))
            if success:
                deleted_count += 1
                logger.info(f"Successfully deleted image {image_id} for user {current_user.id}")
            else:
                failed_ids.append(image_id)
                logger.warning(f"Failed to delete image {image_id} (not found or not owned by user {current_user.id})")
        except Exception as e:
            logger.error(f"Error during hard delete for image {image_id}: {e}")
            failed_ids.append(image_id)

    response_detail = f"Batch delete complete. Deleted: {deleted_count}. Failed/Not Found: {len(failed_ids)}."
    if failed_ids:
        response_detail += f" Failed IDs: {failed_ids}"
    
    logger.info(response_detail)
    return {"detail": response_detail, "deleted_count": deleted_count, "failed_ids": failed_ids}

@router.get("/images/{image_id}/export", 
            responses={ 
                200: {
                    "content": {"image/png": {}}, 
                    "description": "Returns the image with measurements overlaid."
                },
                404: {"description": "Image not found or user doesn't have access to it"}
            },
            response_class=Response
           )
async def export_image_with_measurements(
    image_id: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_active_user)
):
    """Exports the specified image with its measurements drawn onto it."""
    db_image = crud_image.get_accessible_image_by_id(db, image_id, current_user.id)
    if not db_image:
        raise HTTPException(status_code=404, detail="Image not found or user doesn't have access to it")

    measurements = get_measurements_for_image(db, image_id, current_user.id)

    try:
        image_bytes, mime_type = await apply_measurement_overlays(db_image, measurements)
        
        return Response(content=image_bytes, media_type=mime_type)
        
    except FileNotFoundError:
         raise HTTPException(status_code=404, detail=f"Original image file not found at path: {db_image.path}")
    except Exception as e:
        logger.error(f"Error exporting image {image_id}: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to process image for export: {e}")

@router.post("/images/scale", status_code=status.HTTP_202_ACCEPTED)
async def measurement_scale_images(
    request: image_schema.ImageScaleRequest,
    db: Session = Depends(get_db), # Added DB dependency
    current_user: models.User = Depends(get_current_active_user)
):
    """
    Update the measurement scale (pixels, real-world value, unit) for one or more images.
    """
    if not request.image_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No image IDs provided"
        )
        
    image_ids_str = [str(img_id) for img_id in request.image_ids]
    
    updated_count = 0
    failed_ids = []
    updated_images_data = []

    # Create the scale update data object once
    scale_update_data = image_schema.ImageScaleUpdate(
        scale_pixels=request.scale_pixels,
        scale_real_world_value=request.scale_real_world_value,
        scale_unit=request.scale_unit
    )

    try:
        for image_id in image_ids_str:
            try:
                # Use the crud function to update the scale
                updated_image = crud_image.update_image_scale(
                    db=db, 
                    image_id=image_id, 
                    scale_data=scale_update_data, 
                    user_id=str(current_user.id)
                )
                if updated_image:
                    updated_count += 1
                    # Manually construct the response dict, setting is_owned=True
                    response_image_data = {
                        "id": updated_image.id,
                        "filename": updated_image.filename,
                        "original_filename": updated_image.original_filename,
                        "path": updated_image.path, # Consider formatting this as a URL if needed
                        "original_path": updated_image.original_path,
                        "thumbnail_path": updated_image.thumbnail_path,
                        "file_size": updated_image.file_size,
                        "width": updated_image.width,
                        "height": updated_image.height,
                        "mime_type": updated_image.mime_type,
                        "relative_path": updated_image.relative_path,
                        "scale_pixels": updated_image.scale_pixels,
                        "scale_real_world_value": updated_image.scale_real_world_value,
                        "scale_unit": updated_image.scale_unit,
                        "created_at": updated_image.created_at.isoformat() if updated_image.created_at else None,
                        "updated_at": updated_image.updated_at.isoformat() if updated_image.updated_at else None,
                        "is_deleted": updated_image.is_deleted,
                        "user_id": updated_image.user_id,
                        "is_owned": True # Set explicitly since update succeeded for this user
                    }
                    updated_images_data.append(response_image_data)
                else:
                    # Image not found or not owned by user
                    failed_ids.append(image_id)
            except Exception as inner_e:
                # Catch errors during individual updates
                logger.error(f"ERROR updating scale for image {image_id}: {str(inner_e)}")
                failed_ids.append(image_id)

        response_detail = f"Scale update complete. Updated: {updated_count}. Failed/Not Found: {len(failed_ids)}."
        if failed_ids:
            response_detail += f" Failed IDs: {failed_ids}"
        
        logger.info(response_detail)
        return JSONResponse(
            status_code=status.HTTP_200_OK, # Changed to 200 OK for synchronous update
            content={"detail": response_detail, "updated_count": updated_count, "failed_ids": failed_ids, "updated_images": updated_images_data}
        )

    except Exception as e:
        # Catch broader exceptions during the process
        logger.error(f"ERROR processing scale update request for user {current_user.id}: {str(e)}")
        import traceback
        traceback.print_exc()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, 
            detail=f"Failed to process image scale update request: {str(e)}"
        )

#TODO: Use this route in the frontend to restore images from backups
@router.post("/images/restore")
async def restore_images(
    request: image_schema.ImageRestoreRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_active_user)
):
    """
    Restore one or more images to their original state from backups.

    Parameters in request body:
    - image_ids: List of image IDs to restore

    Returns:
    - For single image input: Dict with the restored image data.
    - For multiple image input: Dict with results about the batch operation.
    """
    # Import image processing function here to avoid circular imports - TODO: Move to service layer
    from app.services.image_processing import restore_image_from_backup

    if not request.image_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No image IDs provided"
        )

    processed_count = 0
    failed_ids = []
    processed_images = []

    for image_id in request.image_ids:
        try:
            # Get the image with access check
            db_image = crud_image.get_accessible_image_by_id(db, image_id, current_user.id)
            if not db_image:
                failed_ids.append(image_id)
                continue

            # Get physical path to the image file
            img_path = os.path.join(get_settings().UPLOAD_DIR, db_image.filename)

            # Restore the image from backup
            success = await restore_image_from_backup(img_path)

            if not success:
                failed_ids.append(image_id)
                continue

            # Return the updated image metadata
            # TODO: Refactor this data construction, possibly move to schema/service
            image_url = f"/uploads/{db_image.filename}"
            processed_image = {
                "id": db_image.id,
                "filename": db_image.filename,
                "original_filename": db_image.original_filename,
                "relative_path": db_image.relative_path,
                "width": db_image.width,
                "height": db_image.height,
                "file_size": db_image.file_size,
                "path": image_url,
                "url": image_url,
                "mime_type": db_image.mime_type,
                "scale_pixels": db_image.scale_pixels,
                "scale_real_world_value": db_image.scale_real_world_value,
                "scale_unit": db_image.scale_unit,
                "created_at": db_image.created_at.isoformat() if db_image.created_at else None
            }

            processed_count += 1
            processed_images.append(processed_image)

        except Exception as e:
            logger.error(f"Error restoring image {image_id}: {str(e)}")
            failed_ids.append(image_id)

    # For single image, return the image data directly
    if len(request.image_ids) == 1 and len(processed_images) == 1:
        return processed_images[0]

    # For batch processing, return summary
    return {
        "detail": f"Restored {processed_count} of {len(request.image_ids)} images",
        "processed_count": processed_count,
        "failed_ids": failed_ids,
        "processed_images": processed_images if processed_count > 0 else []
    }