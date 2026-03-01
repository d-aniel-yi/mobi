import time
import logging
from celery import shared_task, Task, current_task, group, chord
from sqlalchemy.orm import Session
import uuid # Import uuid
import asyncio # Import asyncio
from celery.signals import task_revoked
from celery.result import AsyncResult # Import AsyncResult
import redis # Import redis
from redis.exceptions import ConnectionError as RedisConnectionError
from urllib.parse import urlparse
from typing import Dict, Any, Optional, List, Tuple
import os # Import os for path joining
from pathlib import Path
import base64 # Added for base64 decoding
import cv2 # Added for image decoding
import numpy as np # Added for image decoding

from app.db.database import SessionLocal # To get a DB session in the task
from app.services import image_service
from app.services.task_queue.worker import celery_app
from app.core.config import get_settings # Import settings
from app.crud import crud_image # Need for getting image model
# Refactored services
from app.services.transform.image_processor import ImageProcessor
from app.services.storage.file_manager import FileManager
from app.services.storage.thumbnail import ThumbnailGenerator
from app.schemas import image as image_schema # Add this line

# Import the GPU task
from .gpu_sam_tasks import generate_embedding_gpu_task, predict_mask_gpu_task
from app.services import sam_service as sam_service_module # Import for cache access
from app.core.enums import MeasurementTypeEnum # Corrected import path
from app.services.sam_utils import _convert_mask_to_polygon_and_scale # Import from new location

# Import notification service
from app.services.notification_service import NotificationService
from app.schemas.notification import NotificationCreate
from app.core.enums import NotificationSeverityEnum, NotificationTypeEnum

# --- Add Metadata Service Import ---
from app.services.metadata_service import MetadataService


# Configure logging
logging.basicConfig(level=logging.DEBUG)
logger = logging.getLogger(__name__)

# Configure Redis client using settings
redis_client = None
try:
    settings = get_settings()
    # Parse the Redis URL from settings (use Broker URL as it's likely the same)
    redis_url = settings.CELERY_BROKER_URL
    if redis_url:
        parsed_url = urlparse(redis_url)
        redis_host = parsed_url.hostname or 'localhost'
        redis_port = parsed_url.port or 6379
        # Extract db number if present, default to 0
        redis_db = int(parsed_url.path.lstrip('/')) if parsed_url.path and parsed_url.path.lstrip('/').isdigit() else 0
        
        logger.info(f"Attempting to connect to Redis for flags at: {redis_host}:{redis_port}, DB: {redis_db}")
        redis_client = redis.Redis(
            host=redis_host, 
            port=redis_port, 
            db=redis_db, 
            decode_responses=True
        )
        redis_client.ping() # Check connection
        logger.info("Successfully connected to Redis for cancellation flags.")
    else:
        logger.warning("CELERY_BROKER_URL not found in settings. Cannot configure Redis client for flags.")
except RedisConnectionError as e:
    logger.error(f"Failed to connect to Redis for cancellation flags: {e}. Manual cancellation will not work.")
except Exception as e:
    logger.error(f"Error configuring Redis client from settings: {e}", exc_info=True)

# Helper to check cancellation flag
def should_cancel(task_id: str) -> bool:
    if not redis_client:
        return False # Cannot check if Redis is unavailable
    try:
        return redis_client.exists(f"cancel_task:{task_id}") == 1
    except redis.RedisError as e:
        logger.error(f"Redis error checking cancel flag for task {task_id}: {e}")
        return False # Fail safe: don't cancel if Redis check fails

# Helper to clear cancellation flag
def clear_cancel_flag(task_id: str):
    if not redis_client:
        return # Cannot clear if Redis is unavailable
    try:
        redis_client.delete(f"cancel_task:{task_id}")
        logger.debug(f"Cleared Redis cancel flag for task {task_id}")
    except redis.RedisError as e:
        logger.error(f"Redis error clearing cancel flag for task {task_id}: {e}")

# Helper to get a DB session within a task context
def get_task_db() -> Session:
    db = SessionLocal()
    return db
    
# Helper to close DB session    
def close_task_db(db: Session):
    if db:
        db.close()

# --- Map Operation Types to Service Functions ---
# This dictionary maps the 'operation_type' string received from the API
# to the actual image processing function in the image_service module OR the appropriate processor class.
OPERATION_MAP = {
    'adjust': 'image_processor',
    'rotate': 'image_processor',
    'crop': 'image_processor', 
    'scale': 'image_processor',
    'filter': 'image_processor',
    'edges': 'image_processor', 
    'threshold': 'image_processor',
    # --- Add any other operations here ---
}

# --- Helper Function (Now Async and Refactored) ---
async def _process_single_image_with_db(
    task_instance: Task,
    image_id: str, # Expect string ID
    operation_type: str,
    db: Session,
    user_id: str,
    params: dict
) -> Dict[str, Any]:
    """Helper to call a processing function for a single image, handling db and errors."""
    settings = get_settings()
    # FIX: Initialize FileManager correctly with the DB
    file_manager = FileManager(db)
    # FIX: Initialize ThumbnailGenerator correctly with default size
    thumbnail_generator = ThumbnailGenerator()
    image_processor = ImageProcessor() # Instantiate processor

    func_or_method = OPERATION_MAP.get(operation_type)
    if not func_or_method:
        # This should ideally be caught earlier, but good to check
        logger.error(f"Task {task_instance.request.id}: Invalid operation_type '{operation_type}' in helper.")
        return {"image_id": image_id, "status": "failure", "error": f"Invalid operation_type: {operation_type}"}

    # Determine what we're calling based on type
    func_name = "unknown_function"
    if isinstance(func_or_method, str):
        if func_or_method == 'image_processor':
            func_name = f"ImageProcessor.{operation_type}_image"
        else:
            func_name = func_or_method
    else:
        func_name = getattr(func_or_method, '__name__', str(func_or_method))

    try:
        logger.info(f"Task {task_instance.request.id}: Processing image {image_id} (type: {operation_type}) with params: {params}")

        # 1. Get Image DB record (needed for paths and final get_image)
        db_image = crud_image.get_accessible_image_by_id(db, image_id=image_id, user_id=user_id)
        if not db_image:
            logger.warning(f"Task {task_instance.request.id}: Image {image_id} not found or user {user_id} lacks access.")
            return {"image_id": image_id, "status": "skipped", "error": "Image not found or access denied"}

        # 2. Get the modifiable image path - FIXED METHOD
        # FIX: Use direct path construction with the upload dir and filename 
        image_path = os.path.join(settings.UPLOAD_DIR, db_image.filename)
        if not os.path.exists(image_path):
            logger.error(f"Task {task_instance.request.id}: Modifiable image file not found at {image_path}")
            return {"image_id": image_id, "status": "failure", "error": "Image file not found"}
        
        # ** ADDED **: Get original path required for rotation
        original_read_path = None
        if operation_type == 'rotate': # Only get original path if needed
            if not db_image.original_path or not os.path.exists(db_image.original_path):
                logger.error(f"Task {task_instance.request.id}: Original image file not found for image {image_id} at {db_image.original_path}. Rotation cannot be performed.")
                return {"image_id": image_id, "status": "failure", "error": "Original image file missing for rotation"}
            original_read_path = db_image.original_path

        # 3. Execute the operation based on type
        success = False
        new_dims = None
        target_angle = None
        updated_file_size = None # Initialize file size update variable

        if isinstance(func_or_method, str) and func_or_method == 'image_processor':
            # ... (Calls to image_processor methods for adjust, rotate, crop, scale, etc.) ...
            if operation_type == 'adjust':
                success = await image_processor.adjust_image(
                    image_path=image_path,
                    auto_adjust=params.get('autoAdjust', params.get('auto_adjust', True)),
                    brightness=params.get('brightness', 0),
                    contrast=params.get('contrast', 0)
                )
            elif operation_type == 'rotate':
                current_angle = db_image.current_rotation_angle
                angle_change = params.get('angle', 0.0)
                target_angle_raw = current_angle + angle_change
                target_angle = (target_angle_raw + 180) % 360 - 180
                logger.info(f"Task {task_instance.request.id}: Current angle: {current_angle}, Change: {angle_change}, Target: {target_angle}")
                orig_w = db_image.original_width if db_image.original_width else db_image.width
                orig_h = db_image.original_height if db_image.original_height else db_image.height
                new_dims, success = await image_processor.rotate_image(
                    original_read_path=original_read_path,
                    current_save_path=image_path,
                    target_angle=target_angle,
                    orig_w=orig_w,
                    orig_h=orig_h
                )
            elif operation_type == 'crop':
                new_dims, success = await image_processor.crop_image(
                    image_path=image_path,
                    x=params.get('x', 0),
                    y=params.get('y', 0),
                    width=params.get('width', 0),
                    height=params.get('height', 0)
                )
                if success:
                    try:
                        updated_file_size = os.path.getsize(image_path)
                    except OSError as e:
                        logger.error(f"Task {task_instance.request.id}: Could not get file size after crop for {image_id}: {e}")
            elif operation_type == 'scale':
                new_dims, success = await image_processor.scale_image(
                    image_path=image_path,
                    scale_factor=params.get('scale_factor', 1.0),
                    interpolation=params.get('interpolation', 'bilinear')
                )
                if success:
                    try:
                        updated_file_size = os.path.getsize(image_path)
                    except OSError as e:
                        logger.error(f"Task {task_instance.request.id}: Could not get file size after scale for {image_id}: {e}")
            elif operation_type == 'filter':
                success = await image_processor.filter_image(
                    image_path=image_path,
                    filter_type=params.get('filter_type', 'blur'),
                    kernel_size=params.get('kernel_size', 3)
                )
            elif operation_type == 'edges':
                success = await image_processor.detect_edges(
                    image_path=image_path,
                    method=params.get('method', 'canny'),
                    threshold1=params.get('threshold1', 100),
                    threshold2=params.get('threshold2', 200)
                )
            elif operation_type == 'threshold':
                success = await image_processor.threshold_image(
                    image_path=image_path,
                    threshold_value=params.get('threshold_value', 128),
                    max_value=params.get('max_value', 255),
                    threshold_type=params.get('threshold_type', 'binary')
                )
            else:
                raise ValueError(f"Operation {operation_type} not implemented in ImageProcessor")
        else:
            # This block should not be reached with current OPERATION_MAP
            raise ValueError(f"Unexpected entry in OPERATION_MAP: {func_or_method}")

        if not success:
             raise ValueError(f"{operation_type.capitalize()} operation failed for image {image_id}")

        # ** DB Update Logic **
        update_fields = {}
        needs_db_update = False

        # Check if dimensions changed
        if operation_type in ['rotate', 'crop', 'scale'] and new_dims is not None:
            update_fields["width"] = new_dims[0]
            update_fields["height"] = new_dims[1]
            needs_db_update = True

        # Check if rotation angle changed
        if operation_type == 'rotate' and target_angle is not None:
            update_fields["current_rotation_angle"] = target_angle
            needs_db_update = True

        # Check if file size changed (and was successfully retrieved)
        if operation_type in ['crop', 'scale'] and updated_file_size is not None:
            update_fields["file_size"] = updated_file_size
            needs_db_update = True
            
        # Always update the timestamp if the operation succeeded
        if success:
             from datetime import datetime, timezone
             update_fields["updated_at"] = datetime.now(timezone.utc)
             needs_db_update = True # Even if only timestamp changes

        if needs_db_update:
            logger.info(f"Task {task_instance.request.id}: Updating DB for {operation_type} image {image_id} with fields: {list(update_fields.keys())}")
            update_data = image_schema.ImageUpdate(**update_fields)
            updated_db_image = crud_image.update_image(
                db=db,
                image_id=image_id,
                user_id=user_id,
                image_update=update_data
            )
            if not updated_db_image:
                logger.error(f"Task {task_instance.request.id}: Failed to update DB metadata after successful {operation_type} for image {image_id}")
                # Decide if this should cause the overall task to fail
                raise ValueError(f"Failed to update database after {operation_type}")
            db_image = updated_db_image # Use the updated model for thumbnail step

        # 4. Regenerate thumbnail - FIXED METHOD
        # FIX: Derive thumbnail path using the basename pattern
        base_filename = os.path.splitext(os.path.basename(db_image.filename))[0]
        if base_filename.endswith('_orig'):
            base_filename = base_filename[:-5]  # Remove '_orig' suffix
        
        thumbnail_filename = f"{base_filename}_thumb.jpg"
        thumb_path = os.path.join(settings.UPLOAD_DIR, thumbnail_filename)
        
        if os.path.exists(image_path):  # Only regenerate if the source image exists
            logger.info(f"Task {task_instance.request.id}: Regenerating thumbnail for {image_id} at {thumb_path}")
            await thumbnail_generator.generate_thumbnail(Path(image_path), Path(thumb_path))
        else:
            logger.warning(f"Task {task_instance.request.id}: Source image not found, skipping thumbnail regeneration.")

        # 5. Fetch updated image data to return
        # Use the original image_service.get_image for consistent response structure
        updated_image_data = await image_service.get_image(image_id=image_id, db=db, user_id=user_id)

        logger.info(f"Task {task_instance.request.id}: Successfully processed image {image_id} (type: {operation_type})")

        # --- New: create notification ---
        notif_service = NotificationService(db)
        notif = NotificationCreate(
            user_id=user_id,
            message=f"Processing complete for image {db_image.filename}",
            type=NotificationTypeEnum.PROCESSING_COMPLETE,
            severity=NotificationSeverityEnum.INFO,
            related_entity_id=image_id,
            related_entity_type="image",
            payload={"image_id": image_id}
        )
        # Fire and forget WebSocket push
        asyncio.create_task(notif_service.create_and_dispatch(notif))

        return {"image_id": image_id, "status": "success", "result": updated_image_data}

    except Exception as e:
        logger.error(f"Task {task_instance.request.id}: Error processing image {image_id} with {func_name}: {str(e)}", exc_info=True)
        return {"image_id": image_id, "status": "failure", "error": str(e)}

# --- Generic Batch Processing Task ---
@shared_task(bind=True)
def process_image_operation_task(self: Task, image_ids: list[str], user_id: str, operation_type: str, operation_params: dict):
    """
    Generic background task for applying various image operations to a batch of images.
    It uses the operation_type to dispatch to the correct image_service function or processor method.
    Accepts image IDs as strings.
    """
    task_id = self.request.id
    
    # DEBUG LOGGING
    logger.debug("="*80)
    logger.debug(f"TASK EXECUTION DEBUG - Beginning task {task_id}")
    logger.debug(f"Operation type: {operation_type}")
    logger.debug(f"Image IDs (type: {type(image_ids)}): {image_ids}")
    logger.debug(f"User ID (type: {type(user_id)}): {user_id}")
    logger.debug(f"Operation params (type: {type(operation_params)}): {operation_params}")

    # Inspect OPERATION_MAP
    logger.debug(f"OPERATION_MAP entry for '{operation_type}': {OPERATION_MAP.get(operation_type)}")
    logger.debug(f"OPERATION_MAP entry type: {type(OPERATION_MAP.get(operation_type))}")
    logger.debug("="*80)
    
    logger.info(f"Starting generic task {task_id} (type: {operation_type}) for user {user_id} on {len(image_ids)} images with params: {operation_params}")
    
    db = get_task_db()
    
    try:
        total_images = len(image_ids)
        
        # Check if operation_type is valid early
        if operation_type not in OPERATION_MAP:
            logger.error(f"Task {task_id}: Invalid operation_type '{operation_type}'. Must be one of {list(OPERATION_MAP.keys())}")
            # Update state immediately and raise to stop processing
            self.update_state(state='FAILURE', meta={
                'exc_type': 'ValueError',
                'exc_message': f"Invalid operation_type: {operation_type}",
                'total': total_images
            })
            close_task_db(db)
            raise ValueError(f"Invalid operation_type: {operation_type}")

        processed_count = 0
        results = []
        progress = 0

        # Main processing loop
        for image_id in image_ids: # Iterate through string IDs
            # Check custom cancellation flag in Redis
            if should_cancel(task_id):
                logger.info(f"Task {task_id} detected Redis cancellation flag, stopping at {processed_count}/{total_images}")
                clear_cancel_flag(task_id) # Clean up the flag
                # Return results processed so far
                return {
                    'status': 'CANCELLED_BY_FLAG',
                    'message': f'Task stopped by cancellation flag after processing {processed_count} images.',
                    'results': results,
                    'total': total_images,
                    'processed': processed_count
                }

            # Call the async helper function with asyncio.run()
            result = asyncio.run(_process_single_image_with_db(
                task_instance=self,
                image_id=image_id,
                operation_type=operation_type,
                db=db,
                user_id=user_id,
                params=operation_params
            ))
            results.append(result)

            processed_count += 1
            progress = int((processed_count / total_images) * 100)
            
            # Update state after processing each image
            self.update_state(
                state='PROGRESS',
                meta={
                    'current': processed_count,
                    'total': total_images,
                    'progress': progress,
                    'last_processed': image_id # Log string ID
                }
            )

            logger.debug(f"Task {task_id}: Progress {progress}% ({processed_count}/{total_images})")

        # Task completed successfully
        logger.info(f"Task {task_id} (type: {operation_type}) completed successfully for user {user_id}.")
        clear_cancel_flag(task_id) # Clean up flag on success
        return {'status': 'COMPLETED', 'results': results, 'total': total_images}
    except Exception as e:
        logger.error(f"Task {task_id} (type: {operation_type}) failed during processing for user {user_id}: {str(e)}", exc_info=True)
        clear_cancel_flag(task_id) # Clean up flag on failure
        # Ensure state reflects the failure
        self.update_state(state='FAILURE', meta={
            'exc_type': type(e).__name__,
            'exc_message': str(e),
            'current': processed_count,
            'total': total_images,
            'progress': progress
        })
        # Reraise the exception so Celery knows the task failed
        raise
    finally:
        close_task_db(db)

# Register a handler for task revocation (Celery native, leave for logging if it ever works)
@task_revoked.connect
def handle_revoked_task(request=None, **kwargs):
    task_id = request.id if request else 'unknown'
    logger.info(f"[Signal Handler] Task {task_id} was revoked (via Celery signal, potentially not used by our logic)")

@shared_task(bind=True)
def perform_template_matching_task(
    self: Task, 
    user_id: str, 
    template_id: str, # Keep as string, UUID conversion done inside
    matching_threshold: float,
    target_image_id: Optional[str] = None, 
    target_folder_path: Optional[str] = None,
    create_segmentations: bool = False,
    create_rectangles: bool = True,
):
    task_id = self.request.id # This is the ID of the orchestrator task
    logger.info(f"[OrchestratorTask {task_id}] Started: User {user_id}, Template {template_id}, Segments={create_segmentations}, Rects={create_rectangles}")
    self.update_state(state='PENDING', meta={'status': 'Initializing workflow...'})

    db = get_task_db()
    # Imports for crud operations are fine here as they are only used if task proceeds
    from app.crud import crud_template, crud_image
    # sam_service_module for get_image_embedding, generate_embedding_gpu_task for signatures
    # _embedding_chord_callback_process_matches_and_segmentations for the callback signature

    try:
        # 1. Fetch Template (as before, basic validation)
        db_template = crud_template.get_template(db, template_id=uuid.UUID(template_id))
        if not db_template or db_template.user_id != user_id:
            # ... (failure handling as before) ...
            error_msg = f"Template {template_id} not found or not owned by user {user_id}."
            logger.error(f"[OrchestratorTask {task_id}] {error_msg}")
            self.update_state(state='FAILURE', meta={'error': error_msg})
            close_task_db(db)
            return {'status': 'FAILURE', 'error': error_msg}

        if not db_template.template_data_base64:
            # ... (failure handling as before) ...
            error_msg = f"Template {template_id} does not have template_data_base64."
            logger.error(f"[OrchestratorTask {task_id}] {error_msg}")
            self.update_state(state='FAILURE', meta={'error': error_msg})
            close_task_db(db)
            return {'status': 'FAILURE', 'error': error_msg}

        # 2. Determine Target Images (as before)
        images_to_process_models = [] # List of actual DB Image models
        if target_image_id:
            db_target_image = crud_image.get_accessible_image_by_id(db, image_id=uuid.UUID(target_image_id), user_id=user_id)
            if db_target_image: images_to_process_models.append(db_target_image)
        elif target_folder_path is not None:
            images_to_process_models = crud_image.get_images_by_folder(db, user_id=user_id, folder_path=target_folder_path)
        else:
            # ... (failure handling as before) ...
            error_msg = "No target specified for template matching."
            logger.error(f"[OrchestratorTask {task_id}] {error_msg}")
            self.update_state(state='FAILURE', meta={'error': error_msg})
            close_task_db(db)
            return {'status': 'FAILURE', 'error': error_msg}

        if not images_to_process_models:
            logger.info(f"[OrchestratorTask {task_id}] No target images found.")
            self.update_state(state='SUCCESS', meta={'status': 'Completed', 'message': 'No target images to process.'})
            close_task_db(db)
            return {'status': 'SUCCESS', 'message': 'No target images to process.'}

        # Prepare details for the callback (needed regardless of embedding path)
        # This ensures paths and IDs are strings, and basic info is collected.
        images_to_process_details_for_callback = []
        for img_model in images_to_process_models:
            if img_model.path and os.path.exists(img_model.path):
                images_to_process_details_for_callback.append({
                    "id": str(img_model.id),
                    "path": img_model.path,
                    "original_filename": img_model.original_filename,
                    "filename": img_model.filename,
                    "width": img_model.width,
                    "height": img_model.height
                    # Add other relevant, serializable details from img_model if needed by callback
                })
            else:
                logger.warning(f"[OrchestratorTask {task_id}] Image {img_model.id} has invalid path '{img_model.path}'. It will be skipped by callback.")
        
        if not images_to_process_details_for_callback:
            logger.info(f"[OrchestratorTask {task_id}] No images with valid paths found after filtering.")
            self.update_state(state='SUCCESS', meta={'status': 'Completed', 'message': 'No valid images to process.'})
            close_task_db(db)
            return {'status': 'SUCCESS', 'message': 'No valid images to process.'}

        # 3. Workflow Dispatch
        if create_segmentations:
            logger.info(f"[OrchestratorTask {task_id}] Segmentation enabled. Preparing embedding chord for {len(images_to_process_details_for_callback)} images.")
            embedding_task_signatures = []
            images_that_need_embedding_generation = [] # For logging/tracking

            for image_detail in images_to_process_details_for_callback:
                # As per plan, generate_embedding_gpu_task for all images, it will handle its own caching.
                # No pre-check of cache here; the GPU task is responsible for being idempotent or smart about re-caching.
                embedding_task_signatures.append(
                    generate_embedding_gpu_task.s(image_id=image_detail["id"], image_path=image_detail["path"])
                )
                images_that_need_embedding_generation.append(image_detail["id"])
            
            if not embedding_task_signatures:
                logger.warning(f"[OrchestratorTask {task_id}] No valid images to dispatch for embedding, though create_segmentations was true. Proceeding as if no segmentations.")
                # Fall through to non-segmentation path logic
                pass # Let it fall to the else block below
            else:
                embedding_header_group = group(embedding_task_signatures)
                callback_for_embedding_chord = _embedding_chord_callback_process_matches_and_segmentations.s(
                    original_task_id=task_id,
                    user_id=user_id,
                    template_id_str=template_id, # Pass original string template_id
                    matching_threshold=matching_threshold,
                    images_to_process_details=images_to_process_details_for_callback,
                    global_create_segmentations=create_segmentations, # Pass the flag
                    global_create_rectangles=create_rectangles    # Pass the flag
                )
                chord(embedding_header_group)(callback_for_embedding_chord)
                logger.info(f"[OrchestratorTask {task_id}] Dispatched embedding chord for {len(images_that_need_embedding_generation)} images. Callback will handle matching and further segmentation steps.")
                self.update_state(state='PROGRESS', meta={
                    'status': f'Dispatched embedding generation for {len(images_that_need_embedding_generation)} images. Waiting for match and segmentation processing.',
                    'embedding_tasks_dispatched': len(images_that_need_embedding_generation),
                    'total_images_for_workflow': len(images_to_process_details_for_callback)
                })
                close_task_db(db) # Close DB session for this orchestrator task
                return {'status': 'DISPATCHED_EMBEDDING_CHORD', 'embedding_tasks': len(images_that_need_embedding_generation)}

        # Fall-through for create_segmentations=False OR if no embedding signatures were created for segmentation path
        logger.info(f"[OrchestratorTask {task_id}] Segmentation not enabled or no images for embedding. Proceeding with direct match processing (rectangles only or no SAM).")
        # This path implies that _embedding_chord_callback_process_matches_and_segmentations will be called directly (or its logic emulated)
        # but without the embedding generation step. For true V2 plan, this might be a separate task/flow.
        # For now, let's simulate by calling the callback directly, but it expects embedding_task_results.
        # This needs careful thought: if create_segmentations is false, the callback structure isn't quite right.
        
        # SIMPLIFIED PATH FOR NO SEGMENTATIONS: Perform matching and rectangle creation directly here (or dispatch simpler task)
        # This part bypasses the new callback for now if no segmentations.
        # TODO: Align this with V2 plan for non-segmentation flow.
        from app.services.feature_recognition_service import FeatureRecognitionService
        from app.crud import crud_measurement
        from app.core.enums import MeasurementTypeEnum
        recognition_service = FeatureRecognitionService()
        total_matches_found_direct = 0
        
        img_bytes = base64.b64decode(db_template.template_data_base64)
        np_arr = np.frombuffer(img_bytes, np.uint8)
        template_image_data = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)
        if template_image_data is None: raise ValueError("Template decode failed in non-seg path")

        for image_detail in images_to_process_details_for_callback:
            current_image_id = image_detail["id"]
            current_image_path = image_detail["path"]
            target_image_data = recognition_service._load_image(current_image_path)
            if target_image_data is None: continue
            matches = recognition_service.find_matches(target_image_data, template_image_data, matching_threshold)
            if create_rectangles:
                for x,y,w,h,score in matches:
                    rect_data = { 
                        "image_id": str(current_image_id), "measurement_type": MeasurementTypeEnum.RECTANGLE,
                        "points": [{"x": float(x), "y": float(y)}, {"x": float(x+w), "y": float(y)}, {"x": float(x+w), "y": float(y+h)}, {"x": float(x), "y": float(y+h)}]
                    }
                    try: 
                        crud_measurement.create_measurement(db, measurement_data=rect_data, user_id=user_id)
                        total_matches_found_direct += 1
                    except Exception: pass # Log error if needed
        
        logger.info(f"[OrchestratorTask {task_id}] Direct processing (no segmentation) completed. Matches found: {total_matches_found_direct}")
        self.update_state(state='SUCCESS', meta={'status': 'Completed (no segmentation requested/performed)', 'total_matches_found': total_matches_found_direct})
        close_task_db(db)
        return {'status': 'SUCCESS_NO_SEGMENTATION', 'matches_found': total_matches_found_direct}

    except Exception as e:
        logger.error(f"[OrchestratorTask {task_id}] Failed: {e}", exc_info=True)
        self.update_state(state='FAILURE', meta={'error': str(e)})
        # Reraise to ensure Celery marks it as failure if not handled by update_state fully
        # Consider if close_task_db should be in finally for orchestrator
        close_task_db(db) # Ensure DB session is closed on error too
        raise
    # No finally block needed here if all paths close DB or raise

# --- New Task for Metadata Extraction ---
@shared_task(bind=True)
def extract_metadata_task(self: Task, image_id: str, user_id: str):
    """
    Background task to extract and store metadata for a single image.
    """
    task_id = self.request.id
    logger.info(f"Starting metadata extraction task {task_id} for image {image_id} by user {user_id}.")
    self.update_state(state='STARTED', meta={'image_id': image_id})

    db = get_task_db()
    try:
        metadata_service = MetadataService(db=db)
        
        # Run the asynchronous service method
        success = asyncio.run(metadata_service.extract_and_store_metadata(image_id=image_id, user_id=user_id))

        if success:
            logger.info(f"Metadata extraction task {task_id} completed successfully for image {image_id}.")
            return {'status': 'SUCCESS', 'image_id': image_id}
        else:
            logger.warning(f"Metadata extraction task {task_id} for image {image_id} did not succeed (e.g., no metadata found or error).")
            # This is not a task failure, but a process non-success.
            return {'status': 'NO_METADATA', 'image_id': image_id}

    except Exception as e:
        logger.error(f"Metadata extraction task {task_id} for image {image_id} failed: {e}", exc_info=True)
        self.update_state(state='FAILURE', meta={
            'exc_type': type(e).__name__,
            'exc_message': str(e),
            'image_id': image_id
        })
        # Reraise the exception so Celery marks the task as failed
        raise
    finally:
        close_task_db(db)


@shared_task(bind=True)
def _finalize_segmentations_and_save_task_callback(self: Task, gpu_mask_results: List[Any], contexts: List[Dict[str, Any]], parent_task_id: str, initial_user_id: str, initial_total_matches: int):
    task_id = self.request.id
    logger.info(f"Callback task {task_id} (for parent {parent_task_id}) started: Finalizing segmentations from {len(gpu_mask_results)} image processing task(s).")
    db = get_task_db()
    from app.crud import crud_measurement
    from app.services import sam_service as sam_service_module # For _deserialize_mask
    from app.core.enums import MeasurementTypeEnum
    from app.services.sam_utils import _convert_mask_to_polygon_and_scale

    total_segmentations_successfully_created_in_callback = 0
    processed_images_count_in_final_cb = 0

    try:
        # gpu_mask_results is a list of dictionaries, one per image processed by predict_mask_gpu_task
        # Each dictionary contains "batched_mask_results" for that image.
        # contexts is a list of dictionaries, one per image, matching gpu_mask_results.
        # Each context item contains "image_id" and "per_box_contexts".

        for i, image_level_gpu_result in enumerate(gpu_mask_results):
            # Get the corresponding context for this image
            image_context = contexts[i]
            current_image_id_from_context = image_context.get("image_id")
            per_box_contexts_for_this_image = image_context.get("per_box_contexts", [])
            original_size_hw_embedding = image_context.get("original_size_hw_embedding")
            input_size_hw_embedding = image_context.get("input_size_hw_embedding")

            if isinstance(image_level_gpu_result, Exception):
                logger.error(f"Callback task {task_id}: GPU SAM task for image (context index {i}, id: {current_image_id_from_context or 'Unknown'}) failed entirely: {image_level_gpu_result}", exc_info=image_level_gpu_result)
                continue # Move to the next image's results
            
            if not image_level_gpu_result or not isinstance(image_level_gpu_result, dict):
                logger.warning(f"Callback task {task_id}: Unexpected or empty GPU result format for image (context index {i}, id: {current_image_id_from_context or 'Unknown'}). Skipping. Result: {image_level_gpu_result}")
                continue

            batched_mask_data_for_image = image_level_gpu_result.get("batched_mask_results")
            image_id_from_gpu_echo = image_level_gpu_result.get("image_id") # Should match current_image_id_from_context

            if not current_image_id_from_context or image_id_from_gpu_echo != current_image_id_from_context:
                 logger.warning(f"Callback task {task_id}: Mismatch or missing image ID between context ({current_image_id_from_context}) and GPU echo ({image_id_from_gpu_echo}). Skipping this entry.")
                 continue

            if not batched_mask_data_for_image or not isinstance(batched_mask_data_for_image, list):
                logger.warning(f"Callback task {task_id}: 'batched_mask_results' missing or not a list for image {current_image_id_from_context}. Skipping. Data: {batched_mask_data_for_image}")
                continue

            logger.info(f"Callback task {task_id}: Processing {len(batched_mask_data_for_image)} batched masks for image {current_image_id_from_context}.")

            for single_box_mask_data in batched_mask_data_for_image:
                if not single_box_mask_data or not isinstance(single_box_mask_data, dict):
                    logger.warning(f"Callback task {task_id}: Invalid item format in 'batched_mask_results' for image {current_image_id_from_context}. Skipping item. Data: {single_box_mask_data}")
                    continue

                serialized_mask = single_box_mask_data.get("mask_serialized")
                iou_score = single_box_mask_data.get("score")
                original_prompt_box_idx = single_box_mask_data.get("original_prompt_box_index")

                if serialized_mask is None or original_prompt_box_idx is None:
                    logger.warning(f"Callback task {task_id}: Mask or original index missing for a box in image {current_image_id_from_context}. Skipping. Data: {single_box_mask_data}")
                    continue
                
                # Retrieve the specific context for this box using original_prompt_box_idx
                if original_prompt_box_idx >= len(per_box_contexts_for_this_image):
                    logger.error(f"Callback task {task_id}: original_prompt_box_idx {original_prompt_box_idx} out of bounds for per_box_contexts (len {len(per_box_contexts_for_this_image)}) for image {current_image_id_from_context}. Skipping box.")
                    continue
                
                current_box_context = per_box_contexts_for_this_image[original_prompt_box_idx]
                match_score = current_box_context.get("match_score")
                template_id_for_box = current_box_context.get("template_id")
                template_name_for_box = current_box_context.get("template_name")
                original_box_coords_for_log = current_box_context.get("original_box_coords", "N/A")

                try:
                    mask_np = sam_service_module._deserialize_mask(serialized_mask)
                    if mask_np is None or mask_np.size == 0:
                        logger.warning(f"Callback task {task_id}: Deserialized mask empty for image {current_image_id_from_context}, box context: {current_box_context}. Skipping.")
                        continue
                except Exception as e_deserialize:
                    logger.error(f"Callback task {task_id}: Failed to deserialize mask for {current_image_id_from_context}, box {original_box_coords_for_log}: {e_deserialize}", exc_info=True)
                    continue
                
                try:
                    # original_size_hw_embedding and input_size_hw_embedding are from the image_context (same for all boxes in this image)
                    if not original_size_hw_embedding or not input_size_hw_embedding:
                        logger.error(f"Callback task {task_id}: Embedding size info missing in image_context for image {current_image_id_from_context}. Cannot process polygon. Skipping box.")
                        continue
                    
                    polygon_points = _convert_mask_to_polygon_and_scale(
                        mask_np, original_image_size_hw=original_size_hw_embedding, # Use embedding's original size
                        sam_input_image_size_hw=input_size_hw_embedding,    # Use embedding's input size
                        contour_approximation_epsilon_factor=0.005
                    )
                    if not polygon_points:
                        logger.warning(f"Callback task {task_id}: Mask to polygon failed for image {current_image_id_from_context}, box {original_box_coords_for_log}.")
                        continue
                except Exception as e_polygon:
                    logger.error(f"Callback task {task_id}: Error mask-to-polygon for {current_image_id_from_context}, box {original_box_coords_for_log}: {e_polygon}", exc_info=True)
                    continue
                
                polygon_measurement_data = {
                    "image_id": current_image_id_from_context,
                    "measurement_type": MeasurementTypeEnum.POLYGON,
                    "points": polygon_points,
                    "label": f"Segment: {template_name_for_box or 'N/A'}",
                    "figure_metadata": {
                        "confidence": float(match_score if match_score is not None else 0.0), # Template match score
                        "iou_score": float(iou_score if iou_score is not None else 0.0),      # SAM score for this mask
                        "template_id": str(template_id_for_box or 'N/A'),
                        "original_prompt_box_index": original_prompt_box_idx,
                        "generated_by": "sam_gpu_batch_box_chord_callback"
                    },
                    "value": 0, "unit": "px", "color": "#FF00FF" # Default color
                }
                try:
                    crud_measurement.create_measurement(db, measurement_data=polygon_measurement_data, user_id=initial_user_id)
                    total_segmentations_successfully_created_in_callback += 1
                except Exception as e_db_create:
                    logger.error(f"Callback task {task_id}: Failed to create DB measurement for {current_image_id_from_context}, box {original_box_coords_for_log}: {e_db_create}", exc_info=True)
            
            processed_images_count_in_final_cb += 1
        
        logger.info(f"Callback task {task_id} (for parent {parent_task_id}) completed. Processed {processed_images_count_in_final_cb} image(s) and created {total_segmentations_successfully_created_in_callback} segmentations in total.")
        try:
            from celery.result import AsyncResult as CeleryAsyncResult # Local import to avoid issues if not always available
            parent_task_result = CeleryAsyncResult(parent_task_id)
            current_parent_meta = parent_task_result.info if isinstance(parent_task_result.info, dict) else {}
            
            # Accumulate if parent task already has counts
            existing_segmentations = current_parent_meta.get('total_segmentations_created', 0)
            
            final_meta_update = {
                'status': f'Completed. All segmentations finalized by callback {task_id}.',
                'total_segmentations_created': existing_segmentations + total_segmentations_successfully_created_in_callback,
                'processed_images_finalized_count': processed_images_count_in_final_cb, # How many images had their SAM results processed here
                # 'total_matches_found': current_parent_meta.get('total_matches_for_rectangles', initial_total_matches), # This was set by previous callback
                'segmentation_finalization_callback_id': task_id,
                'segmentations_created_in_this_final_callback': total_segmentations_successfully_created_in_callback
            }
            # Merge with existing meta to preserve other fields like 'total_matches_for_rectangles'
            updated_meta = {**current_parent_meta, **final_meta_update}

            parent_task_result.backend.store_result(parent_task_id, updated_meta, "SUCCESS")
            logger.info(f"Callback {task_id}: Attempted to update parent task {parent_task_id} state to SUCCESS with final segmentation counts.")
        except Exception as e_update_parent:
            logger.error(f"Callback {task_id}: Error updating parent task {parent_task_id} state: {e_update_parent}", exc_info=True)
        
        return {'status': 'SUCCESS', 'segmentations_created_in_final_callback': total_segmentations_successfully_created_in_callback, 'processed_images_count': processed_images_count_in_final_cb}
    except Exception as e:
        logger.error(f"Callback task {task_id} (for parent {parent_task_id}) failed catastrophically: {e}", exc_info=True)
        try:
            from celery.result import AsyncResult as CeleryAsyncResult
            parent_task_result = CeleryAsyncResult(parent_task_id)
            failure_meta = {'error': f'Error in _finalize_segmentations_and_save_task_callback {task_id}: {str(e)}', 'callback_id': task_id }
            parent_task_result.backend.store_result(parent_task_id, failure_meta, "FAILURE")
        except Exception as e_store_fail:
            logger.error(f"Callback {task_id}: Further error storing failure for parent task {parent_task_id}: {e_store_fail}")
        raise
    finally:
        close_task_db(db)

@shared_task(bind=True)
def _embedding_chord_callback_process_matches_and_segmentations(
    self: Task, 
    embedding_task_results: List[Optional[Dict[str, Any]]],
    original_task_id: str, 
    user_id: str, 
    template_id_str: str, 
    matching_threshold: float,
    images_to_process_details: List[Dict[str, Any]],
    global_create_segmentations: bool,
    global_create_rectangles: bool
):
    callback_task_id = self.request.id
    logger.info(f"[CallbackTask {callback_task_id} for OriginalTask {original_task_id}] Started.")
    logger.info(f"Received {len(embedding_task_results)} results from embedding header (expected to be None due to ignore_result).")
    
    db = get_task_db()
    from app.services.feature_recognition_service import FeatureRecognitionService
    from app.crud import crud_template, crud_measurement
    # Ensure sam_service_module is available (should be imported globally in tasks.py)
    # from app.services import sam_service as sam_service_module 
    # predict_mask_gpu_task, _finalize_segmentations_and_save_task_callback are also globally available

    recognition_service = FeatureRecognitionService()
    total_matches_found_in_callback = 0
    all_segmentation_items_for_chord = [] # This will now store one item per image (if SAM is used)

    try:
        db_template = crud_template.get_template(db, template_id=uuid.UUID(template_id_str))
        if not db_template or db_template.user_id != user_id:
            error_msg = f"Template {template_id_str} not found or not owned by user {user_id}."
            # ... (handle error, update parent task) ...
            logger.error(f"[CallbackTask {callback_task_id}] {error_msg}")
            # Simplified error handling for brevity, ensure parent task is updated
            self.update_state(state='FAILURE', meta={'error': error_msg, 'original_task_id': original_task_id})
            close_task_db(db)
            raise ValueError(error_msg)
        if not db_template.template_data_base64:
            error_msg = f"Template {template_id_str} lacks base64 data."
            logger.error(f"[CallbackTask {callback_task_id}] {error_msg}")
            self.update_state(state='FAILURE', meta={'error': error_msg, 'original_task_id': original_task_id})
            close_task_db(db)
            raise ValueError(error_msg)
            
        img_bytes = base64.b64decode(db_template.template_data_base64)
        np_arr = np.frombuffer(img_bytes, np.uint8)
        template_image_data = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)
        if template_image_data is None: 
            error_msg = "Template decode failed in callback"
            logger.error(f"[CallbackTask {callback_task_id}] {error_msg}")
            self.update_state(state='FAILURE', meta={'error': error_msg, 'original_task_id': original_task_id})
            close_task_db(db)
            raise ValueError(error_msg)

        processed_images_count_in_callback = 0
        for idx, image_detail in enumerate(images_to_process_details):
            current_image_id = image_detail["id"]
            current_image_path = image_detail["path"]
            current_image_filename = image_detail.get("original_filename") or image_detail.get("filename", "Unknown")
            logger.info(f"[CallbackTask {callback_task_id}] Processing image {current_image_id} ({current_image_filename}) ({idx+1}/{len(images_to_process_details)}).")
            
            # ... (Optional: Update original_task_id PROGRESS state here) ...

            target_image_data = recognition_service._load_image(current_image_path)
            if target_image_data is None: 
                logger.warning(f"[CallbackTask {callback_task_id}] Could not load image data for {current_image_id}. Skipping.")
                processed_images_count_in_callback +=1
                continue

            matches = recognition_service.find_matches(target_image_data, template_image_data, matching_threshold)
            logger.info(f"[CallbackTask {callback_task_id}] Found {len(matches)} matches in image {current_image_id}.")

            # For collecting SAM prompts for the current image
            batch_box_coords_for_sam = []
            per_box_contexts_for_sam = [] # To map results back

            if matches:
                for x, y, w, h, score in matches:
                    if global_create_rectangles:
                        # ... (Create rectangle measurement as before) ...
                        rect_measurement_data = { 
                            "image_id": str(current_image_id),
                            "measurement_type": MeasurementTypeEnum.RECTANGLE,
                            "points": [{"x": float(x), "y": float(y)}, {"x": float(x + w), "y": float(y)}, {"x": float(x + w), "y": float(y + h)}, {"x": float(x), "y": float(y + h)}],
                            "label": f"Match: {db_template.name}",
                            "figure_metadata": {"confidence": float(score), "template_id": template_id_str},
                            "value": 0, "unit": "px", "color": "#00FF00"
                        }
                        try: 
                            crud_measurement.create_measurement(db, measurement_data=rect_measurement_data, user_id=user_id)
                            total_matches_found_in_callback +=1
                        except Exception as e_rect: 
                            logger.error(f"[CallbackTask {callback_task_id}] Failed create rect for {current_image_id}: {e_rect}")

                    if global_create_segmentations:
                        # Collect box and its context for batch SAM processing
                        box_coords = (int(x), int(y), int(x + w), int(y + h))
                        batch_box_coords_for_sam.append(list(box_coords))
                        per_box_contexts_for_sam.append({
                            "original_box_coords": box_coords, # For mapping back after SAM
                            "match_score": score,
                            "template_id": template_id_str, # Retain template_id per box
                            "template_name": db_template.name # Retain template_name per box
                        })
            
            # After processing all matches for the current image, if segmentations are needed and boxes were found:
            if global_create_segmentations and batch_box_coords_for_sam:
                try:
                    logger.debug(f"[CallbackTask {callback_task_id}] Attempting to get embedding from cache for {current_image_id} for batch SAM processing.")
                    embedding_data = sam_service_module.get_image_embedding(image_id=str(current_image_id))
                    
                    if embedding_data:
                        logger.debug(f"[CallbackTask {callback_task_id}] Embedding found for {current_image_id}. Preparing batch SAM task.")
                        serialized_features = embedding_data.get("features_serialized")
                        original_size_hw = embedding_data.get("original_size_hw")
                        input_size_hw = embedding_data.get("input_size_hw")

                        if not all([serialized_features, original_size_hw, input_size_hw]):
                            logger.warning(f"[CallbackTask {callback_task_id}] Incomplete embedding data from cache for {current_image_id}. Skipping SAM for this image.")
                        else:
                            # Dispatch ONE SAM task per image, with all its boxes
                            sam_task_signature = predict_mask_gpu_task.s(
                                image_id=str(current_image_id), 
                                serialized_features=serialized_features, 
                                original_size_hw=original_size_hw, 
                                input_size_hw=input_size_hw, 
                                batch_prompt_boxes=batch_box_coords_for_sam, # New parameter name for list of boxes
                                multimask_output=True # This might need to be False for batched box prompts or handled differently by SAM predictor
                            )
                            # Context for the _finalize_segmentations_and_save_task_callback
                            # This context now pertains to one image and its batch of boxes
                            context_for_final_seg_callback = {
                                "image_id": str(current_image_id),
                                "per_box_contexts": per_box_contexts_for_sam, # List of contexts for each box in the batch
                                "original_size_hw_embedding": original_size_hw, # From embedding
                                "input_size_hw_embedding": input_size_hw,       # From embedding
                                # "template_id": template_id_str, # Already in per_box_contexts
                                # "template_name": db_template.name # Already in per_box_contexts
                            }
                            all_segmentation_items_for_chord.append({
                                "dispatch_signature": sam_task_signature, 
                                "context_for_callback": context_for_final_seg_callback
                            })
                    else: 
                        logger.warning(f"[CallbackTask {callback_task_id}] Embedding NOT FOUND in cache for {current_image_id}. Skipping SAM for this image. This image might have failed embedding generation.")
                except Exception as e_prep_batch_sam_sig: 
                    logger.error(f"[CallbackTask {callback_task_id}] Error preparing batch SAM signature for image {current_image_id}: {e_prep_batch_sam_sig}", exc_info=True)
            
            processed_images_count_in_callback +=1

        if global_create_segmentations and all_segmentation_items_for_chord:
            # ... (Dispatch segmentation chord as before) ...
            # The structure of all_segmentation_items_for_chord has changed slightly:
            # Each item's "dispatch_signature" is for one image (batch of boxes)
            # Each item's "context_for_callback" contains info for that image and its list of box contexts
            mask_task_signatures = [item["dispatch_signature"] for item in all_segmentation_items_for_chord]
            mask_task_contexts = [item["context_for_callback"] for item in all_segmentation_items_for_chord]

            if mask_task_signatures:
                logger.info(f"[CallbackTask {callback_task_id}] Dispatching final segmentation chord for {len(mask_task_signatures)} image(s) (each with batched SAM prompts).")
                seg_header_group = group(mask_task_signatures)
                seg_callback_signature = _finalize_segmentations_and_save_task_callback.s(
                    # gpu_mask_results will be a list, each item is the result of one predict_mask_gpu_task (itself a list of mask data)
                    contexts=mask_task_contexts, # Pass the list of contexts (one per image)
                    parent_task_id=original_task_id, 
                    initial_user_id=user_id, 
                    initial_total_matches=total_matches_found_in_callback # This might need re-evaluation if matches are counted differently
                )
                chord(seg_header_group)(seg_callback_signature)
                # Update parent task state
                try:
                    parent_task_result = AsyncResult(original_task_id)
                    parent_task_result.backend.store_result(original_task_id, {
                        'status': f'Dispatched segmentation processing for {len(mask_task_signatures)} images by callback {callback_task_id}.',
                        'processed_images_count': processed_images_count_in_callback,
                        'total_matches_for_rectangles': total_matches_found_in_callback, # Rectangles are created here
                        'segmentation_tasks_dispatched': len(mask_task_signatures),
                        'callback_id': callback_task_id
                    }, "PROGRESS")
                except Exception as e_update_parent:
                    logger.error(f"[CallbackTask {callback_task_id}] Error updating parent task {original_task_id} state after dispatching seg chord: {e_update_parent}")

        else: # No segmentation tasks to dispatch OR segmentation was disabled
            logger.info(f"[CallbackTask {callback_task_id}] No segmentation tasks to dispatch or segmentation was disabled. Processed {processed_images_count_in_callback} images.")
            try:
                parent_task_result = AsyncResult(original_task_id)
                final_meta = {
                    'status': 'Completed', 
                    'processed_images_count': processed_images_count_in_callback,
                    'total_matches_found': total_matches_found_in_callback, # Matches for rectangles
                    'total_segmentations_created': 0,
                    'details_summary': f"{processed_images_count_in_callback} images processed by {callback_task_id}. No segmentation chord dispatched.",
                    'callback_id': callback_task_id
                }
                parent_task_result.backend.store_result(original_task_id, final_meta, "SUCCESS")
                logger.info(f"[CallbackTask {callback_task_id}] Updated parent {original_task_id} to SUCCESS (no seg chord or no seg items).")
            except Exception as e_update_parent_final:
                logger.error(f"[CallbackTask {callback_task_id}] Failed to update parent {original_task_id} to SUCCESS (no seg chord): {e_update_parent_final}")
        
        return {'status': 'Callback completed its phase', 'matches_for_rectangles_created': total_matches_found_in_callback, 'segmentation_processing_items_prepared': len(all_segmentation_items_for_chord)}
    except Exception as e_main_cb:
        # ... (Error handling and update parent task to FAILURE, as before) ...
        logger.error(f"[CallbackTask {callback_task_id} for OriginalTask {original_task_id}] Main error: {e_main_cb}", exc_info=True)
        try:
            parent_task_result = AsyncResult(original_task_id)
            failure_meta = {
                'error': f'Error in _embedding_chord_callback {callback_task_id}: {str(e_main_cb)}',
                'callback_id': callback_task_id 
            }
            parent_task_result.backend.store_result(original_task_id, failure_meta, "FAILURE")
        except Exception as e_update_fail:
            logger.error(f"[CallbackTask {callback_task_id}] Further error updating parent {original_task_id} to FAILURE: {e_update_fail}")
        raise
    finally:
        close_task_db(db)

# --- Celery Task for Image Deletion (Example, unrelated to current refactor but good to have in tasks.py) ---
@shared_task(bind=True)
def delete_unused_images_task(self: Task, age_threshold_days: int = 7) -> Dict[str, Any]:
    # ... existing code ...
    pass
