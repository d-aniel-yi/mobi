from fastapi import APIRouter, Depends, HTTPException, status
from celery.result import AsyncResult
from typing import Any, List, Optional
import logging
import redis # Import redis
from redis.exceptions import ConnectionError as RedisConnectionError # Import specific exception
from urllib.parse import urlparse # Import urlparse
from sqlalchemy.orm import Session

# Updated import for celery_app
from app.services.task_queue import celery_app
from ..schemas.task import TaskCreate, TaskCreatedResponse, TaskStatusResponse
# Import the single generic task instead of specific ones
from ..services.task_queue.tasks import process_image_operation_task, perform_template_matching_task
from ..services import auth as auth_service # Corrected import for auth dependencies
from ..db import models # Import User model from db.models
from ..core.config import get_settings # Import settings
from app.db.database import get_db
from ..schemas.feature_recognition import RecognizeWithTemplateTaskRequest # Added schema import

# Configure logging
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
        
        logger.info(f"Attempting to connect to Redis for API flags at: {redis_host}:{redis_port}, DB: {redis_db}")
        redis_client = redis.Redis(
            host=redis_host, 
            port=redis_port, 
            db=redis_db, 
            decode_responses=True
        )
        redis_client.ping() # Check connection
        logger.info("Successfully connected to Redis for API cancellation flags.")
    else:
        logger.warning("CELERY_BROKER_URL not found in settings. Cannot configure API Redis client.")
except RedisConnectionError as e:
    logger.error(f"Failed to connect to Redis from API: {e}. Manual cancellation via API will not work.")
    # Keep redis_client as None
except Exception as e:
    logger.error(f"Error configuring API Redis client from settings: {e}", exc_info=True)
    # Keep redis_client as None

router = APIRouter(
    prefix="/api/tasks",
    tags=["background-tasks"],
    responses={404: {"description": "Not found"}},
)

@router.post("", response_model=TaskCreatedResponse, status_code=status.HTTP_202_ACCEPTED)
def create_task(
    task_in: TaskCreate,
    current_user: models.User = Depends(auth_service.get_current_active_user) # Corrected dependency call
) -> Any:
    """
    Creates and starts a new background task using the generic processor.
    Requires task_type to determine the operation.
    Returns the task ID immediately.
    """
    # We still need the task_type from the input to pass to the generic task
    operation_type = task_in.task_type 
    # Optional: Add validation here to check if operation_type is known/supported 
    # (although the task itself also validates this)
    # if operation_type not in tasks.OPERATION_MAP: # Assuming OPERATION_MAP is accessible
    #     raise HTTPException(status_code=400, detail=f"Invalid task_type: {operation_type}")
        
    # --- Pass user_id to the task --- 
    user_id_str = str(current_user.id) # Ensure user ID is passed as string
    
    # Send the single generic task to the queue
    task = process_image_operation_task.delay(
        image_ids=task_in.image_ids, 
        user_id=user_id_str, 
        operation_type=operation_type, # Pass the type
        operation_params=task_in.params if task_in.params else {} # Pass the params
    )
    
    return {"task_id": task.id, "status": "PENDING"}

@router.post("/recognize_features/template_match", response_model=TaskCreatedResponse, status_code=status.HTTP_202_ACCEPTED)
def create_template_match_task(
    task_in: RecognizeWithTemplateTaskRequest,
    current_user: models.User = Depends(auth_service.get_current_active_user)
):
    """
    Creates and starts a new background task for template matching.
    When create_segmentations is enabled, will also generate polygon segmentations using SAM.
    """
    if not task_in.target_image_id and task_in.target_folder_path is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, 
            detail="Either target_image_id or target_folder_path must be provided."
        )
    if task_in.target_image_id and task_in.target_folder_path is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, 
            detail="Provide either target_image_id or target_folder_path, not both."
        )

    user_id_str = str(current_user.id)
    template_id_str = str(task_in.template_match_params.template_id)
    
    # Make sure we have explicit values for these flags (not None)
    create_rectangles = False if task_in.template_match_params.create_rectangles is False else True
    create_segmentations = True if task_in.template_match_params.create_segmentations else False
    
    logger.info(f"Template match task params - create_rectangles: {create_rectangles}, create_segmentations: {create_segmentations}")
    
    task = perform_template_matching_task.delay(
        user_id=user_id_str,
        template_id=template_id_str,
        matching_threshold=task_in.template_match_params.matching_threshold,
        target_image_id=str(task_in.target_image_id) if task_in.target_image_id else None,
        target_folder_path=task_in.target_folder_path,
        create_segmentations=create_segmentations,
        create_rectangles=create_rectangles
    )
    
    return {"task_id": task.id, "status": "PENDING"}

@router.get("/{task_id}", response_model=TaskStatusResponse)
def get_task_status(
    task_id: str,
    current_user: models.User = Depends(auth_service.get_current_active_user) # Corrected dependency call
) -> Any:
    """
    Retrieves the status, progress, and result (if available) of a background task.
    (No changes needed here for the generic task refactor)
    """
    task_result = AsyncResult(task_id, app=celery_app)
    
    response_data = {
        "task_id": task_id,
        "status": task_result.status,
        "progress": None, # Default
        "result": None, # Default
        "error": None # Default
    }
    
    # Extract info based on status - Celery uses task_result.info for custom states like PROGRESS/FAILURE meta
    # and task_result.result for the final return value on SUCCESS.
    info = task_result.info
    
    if task_result.status == "PROGRESS":
        if isinstance(info, dict):
            response_data["progress"] = info # task_result.info should contain {current, total, progress}
        else:
             # Handle case where info might not be a dict yet or progress not set
             response_data["progress"] = {"current": 0, "total": "?", "progress": 0} # Provide a default
    elif task_result.status == "SUCCESS":
        response_data["result"] = task_result.result # Return value of the task
    elif task_result.status == "FAILURE":
        # Attempt to extract structured error details from the task's meta (set via update_state)
        if isinstance(info, dict):
            response_data["error"] = {
                "type": info.get('exc_type', 'Unknown'),
                "message": info.get('exc_message', 'Task failed without details')
            }
        else: # Fallback if info isn't a dict (e.g., Celery default exception info)
            response_data["error"] = {"type": "Exception", "message": str(info)}
            
    # Optional: More robust check for invalid task IDs might be needed.
    # Currently, an invalid ID might appear as PENDING indefinitely.
            
    return response_data

@router.post("/{task_id}/cancel", status_code=status.HTTP_200_OK)
def cancel_task(
    task_id: str,
    current_user: models.User = Depends(auth_service.get_current_active_user) # Ensure user is authenticated
) -> Any:
    """
    Requests cancellation of a background task by setting a flag in Redis.
    """
    logger.info(f"User {current_user.id} requesting cancellation via Redis flag for task {task_id}")
    task_result = AsyncResult(task_id, app=celery_app)
    
    # Check current status - avoid setting flag for completed tasks
    if task_result.status in ["SUCCESS", "FAILURE", "REVOKED"]:
        logger.warning(f"Task {task_id} is already in a terminal state ({task_result.status}). No cancellation flag set.")
        return {"task_id": task_id, "status": task_result.status, "message": f"Task already in terminal state: {task_result.status}"}
    
    if not redis_client:
        logger.error(f"Redis client unavailable. Cannot set cancellation flag for task {task_id}.")
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Redis connection error, cannot process cancellation request.")

    try:
        # Set the cancellation flag in Redis with an expiry (e.g., 1 hour = 3600 seconds)
        redis_client.set(f"cancel_task:{task_id}", "1", ex=3600)
        logger.info(f"Cancellation flag set in Redis for task {task_id}")
        # NOTE: We do NOT call task_result.revoke() anymore
        return {"task_id": task_id, "status": "CANCEL_REQUESTED", "message": "Cancellation flag set."}
    except redis.RedisError as e:
        logger.error(f"Redis error setting cancel flag for task {task_id}: {e}", exc_info=True)
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Failed to set cancellation flag for task {task_id}")
    except Exception as e:
         logger.error(f"Generic error attempting to set cancel flag for task {task_id}: {str(e)}", exc_info=True)
         raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Failed to set cancellation flag for task {task_id}") 