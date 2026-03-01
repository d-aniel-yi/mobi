import os
import cv2
import numpy as np
from typing import Optional, Tuple, Dict, Any, List
import logging
from celery.result import AsyncResult
import redis
import json
import threading # Added for lock
import time # Added for polling sleep

from ..core.config import get_settings, BASE_DIR
from .task_queue.gpu_sam_tasks import generate_embedding_gpu_task, predict_mask_gpu_task

settings = get_settings() # Can still get settings at module level for things like logger config if needed
logger = logging.getLogger(__name__)

# Global variable for the client, initialized to None
_sam_service_redis_client: Optional[redis.Redis] = None
_redis_init_lock = threading.Lock()


def get_sam_redis_client() -> Optional[redis.Redis]:
    """
    Provides a Redis client instance for SAM service.
    Initializes it on first call within the current process.
    """
    global _sam_service_redis_client
    if _sam_service_redis_client is None:
        with _redis_init_lock:
            if _sam_service_redis_client is None: # Double-check after acquiring lock
                try:
                    current_settings = get_settings() # Get settings at the point of initialization
                    redis_url_to_use = current_settings.get_redis_url()
                    if not redis_url_to_use:
                        logger.error("Redis URL is not configured for SAM service via getter. Cache will be unavailable.")
                        # _sam_service_redis_client will remain None
                    else:
                        logger.info(f"Attempting to connect to Redis for SAM service at {redis_url_to_use} (via getter)...")
                        client = redis.Redis.from_url(redis_url_to_use, decode_responses=False) # decode_responses=False for bytes
                        client.ping()
                        _sam_service_redis_client = client
                        logger.info(f"Successfully connected to Redis for SAM service via get_sam_redis_client().")
                except redis.exceptions.ConnectionError as e:
                    logger.error(f"Could not connect to Redis for SAM service via get_sam_redis_client(): {e}", exc_info=True)
                    _sam_service_redis_client = None 
                except Exception as e_init:
                    logger.error(f"An unexpected error occurred during Redis client initialization via get_sam_redis_client(): {e_init}", exc_info=True)
                    _sam_service_redis_client = None
    return _sam_service_redis_client


# Cache for image embeddings from GPU tasks
# Structure: {image_id: {"features_serialized": List, "original_size_hw": (h, w), "input_size_hw": (h,w) }}
# _embedding_cache: Dict[str, Dict[str, Any]] = {}

# Helper to create a Redis key for SAM embeddings
def _get_sam_embedding_redis_key(image_id: str) -> str:
    return f"sam_embedding:{image_id}"

def _deserialize_mask(serialized_mask: List[List[bool]]) -> np.ndarray:
    """Deserializes a list of lists back to a NumPy boolean mask."""
    return np.array(serialized_mask, dtype=bool)

def get_image_embedding(image_id: str) -> Optional[Dict[str, Any]]:
    """
    Retrieves SAM image embeddings from Redis.
    Embeddings are expected to be pre-generated and cached by GPU tasks.

    Returns:
        - If cached: A dictionary containing serialized features and size info.
        - If not cached or Redis error: None.
    """
    client = get_sam_redis_client()
    if not client:
        logger.error("Redis client not available in get_image_embedding (via getter).")
        return None
    
    redis_key = _get_sam_embedding_redis_key(image_id)
    try:
        cached_data_bytes = client.get(redis_key)
        if cached_data_bytes:
            embedding_data = json.loads(cached_data_bytes.decode('utf-8')) # Deserialize from JSON string
            logger.info(f"Returning cached SAM embedding from Redis for image_id: {image_id}")
            return embedding_data
        else:
            logger.info(f"[SAM_SERVICE] Embedding for {image_id} not found in Redis cache.")
            return None
    except redis.exceptions.RedisError as e:
        logger.error(f"Redis error in get_image_embedding for {image_id}: {e}", exc_info=True)
        return None
    except json.JSONDecodeError as e:
        logger.error(f"Error deserializing embedding data from Redis for {image_id}: {e}", exc_info=True)
        # Potentially delete the corrupted key
        try:
            client.delete(redis_key)
            logger.warning(f"Deleted potentially corrupted Redis key: {redis_key}")
        except redis.exceptions.RedisError as del_e:
            logger.error(f"Failed to delete corrupted Redis key {redis_key}: {del_e}", exc_info=True)
        return None

def cache_image_embedding(image_id: str, embedding_data: Dict[str, Any], expiration_seconds: int = 3600) -> bool:
    """
    Caches SAM image embedding data into Redis.

    Args:
        image_id: Unique identifier for the image.
        embedding_data: Dictionary containing embedding features and metadata.
                        Expected keys: "features_serialized", "original_size_hw", "input_size_hw".
        expiration_seconds: Expiration time for the cache entry in seconds.

    Returns:
        True if caching was successful, False otherwise.
    """
    client = get_sam_redis_client()
    if not client:
        logger.error("Redis client not available in cache_image_embedding (via getter).")
        return False

    if not all(k in embedding_data for k in ["features_serialized", "original_size_hw", "input_size_hw"]):
        logger.error(f"Embedding data for {image_id} is incomplete. Cannot cache.")
        return False

    redis_key = _get_sam_embedding_redis_key(image_id)
    try:
        serialized_data = json.dumps(embedding_data) # Serialize to JSON string
        client.setex(redis_key, expiration_seconds, serialized_data.encode('utf-8'))
        logger.info(f"Successfully cached SAM embedding to Redis for image_id: {image_id} with expiration {expiration_seconds}s.")
        return True
    except redis.exceptions.RedisError as e:
        logger.error(f"Redis error in cache_image_embedding for {image_id}: {e}", exc_info=True)
        return False
    except TypeError as e: # Catches JSON serialization errors
        logger.error(f"Error serializing embedding data for Redis for {image_id}: {e}", exc_info=True)
        return False

def predict_polygon_from_point(
    image_id: str, 
    image_path: str, # Still useful for logging or context, though not directly for GPU task if path isn't passed
    point_coords: Tuple[int, int],
    point_label: int = 1,
    # embedding_data parameter removed as per V2 plan, it will be fetched or generated
) -> Optional[AsyncResult]: # Returns AsyncResult for the GPU mask prediction task
    """
    Dispatches a GPU task to generate a mask for an image given a point prompt.
    If embeddings are not in Redis, it will dispatch a task to generate them on-the-fly and wait for it.
    The generate_embedding_gpu_task is responsible for caching to Redis.
    Returns the AsyncResult for the predict_mask_gpu_task.
    """
    logger.info(f"[SAM_SERVICE] Requesting SAM prediction (point) for image {image_id}")
    
    embedding_data = get_image_embedding(image_id) # Check Redis first

    if not embedding_data:
        logger.info(f"[SAM_SERVICE] Embedding not found in Redis for {image_id}. Dispatching generation task.")
        if not image_path or not os.path.exists(image_path): # image_path is crucial here
            logger.error(f"[SAM_SERVICE] Image path '{image_path}' is invalid or does not exist. Cannot generate embeddings for {image_id}.")
            return None
        try:
            embedding_task_async_result = generate_embedding_gpu_task.delay(image_id=image_id, image_path=image_path)
            logger.info(f"[SAM_SERVICE] Dispatched embedding generation task {embedding_task_async_result.id} for {image_id}. Polling for cache...")
            
            max_wait_seconds = settings.SAM_EMBEDDING_GENERATION_TIMEOUT_SECONDS 
            poll_interval_seconds = 1 
            waited_seconds = 0
            while waited_seconds < max_wait_seconds:
                embedding_data = get_image_embedding(image_id)
                if embedding_data:
                    logger.info(f"[SAM_SERVICE] Embedding for {image_id} found in Redis after {waited_seconds}s polling.")
                    break
                time.sleep(poll_interval_seconds)
                waited_seconds += poll_interval_seconds
                if waited_seconds % 10 == 0: # Log progress periodically
                    logger.info(f"[SAM_SERVICE] Still waiting for embedding for {image_id} ({waited_seconds}/{max_wait_seconds}s)... Task ID: {embedding_task_async_result.id}")
            
            if not embedding_data:
                logger.error(f"[SAM_SERVICE] Embedding for {image_id} NOT found in Redis after {max_wait_seconds}s. Generation might have failed or timed out. Task ID: {embedding_task_async_result.id}")
                # No .get() call here as generate_embedding_gpu_task has ignore_result=True
                return None
        except TimeoutError:
            logger.error(f"[SAM_SERVICE] On-the-fly embedding generation timed out for {image_id}.")
            return None
        except Exception as e_embed_gen:
            logger.error(f"[SAM_SERVICE] Exception during on-the-fly embedding generation for {image_id}: {e_embed_gen}", exc_info=True)
            return None

    if not embedding_data: 
        logger.error(f"[SAM_SERVICE] No embedding data available for {image_id} for point prediction after all attempts.")
        return None

    if not all(k in embedding_data for k in ["features_serialized", "original_size_hw", "input_size_hw"]):
        logger.error(f"[SAM_SERVICE] Error: Embedding data for {image_id} (from cache) is incomplete for point prediction.")
        return None

    serialized_features = embedding_data["features_serialized"]
    original_size_hw = embedding_data["original_size_hw"]
    input_size_hw = embedding_data["input_size_hw"]
        
    try:
        task_result_async = predict_mask_gpu_task.delay(
            image_id=image_id,
            serialized_features=serialized_features,
            original_size_hw=original_size_hw,
            input_size_hw=input_size_hw,
            prompt_coords_xy=[[point_coords[0], point_coords[1]]],
            prompt_labels=[point_label],
            box_coords_xyxy=None,
            multimask_output=True
        )
        logger.info(f"[SAM_SERVICE] Dispatched GPU mask prediction task (point) for {image_id}: {task_result_async.id}")
        return task_result_async
    except Exception as e:
        logger.error(f"[SAM_SERVICE] Error dispatching GPU mask prediction task (point) for {image_id}: {e}", exc_info=True)
        return None

def predict_polygon_from_box(
    image_id: str,
    image_path: str, # Still useful for logging or context
    box_coords: Tuple[int, int, int, int],
    # embedding_data parameter removed as per V2 plan
) -> Optional[AsyncResult]: # Returns AsyncResult for the GPU mask prediction task
    """
    Dispatches a GPU task to generate a mask for an image given a box prompt.
    If embeddings are not in Redis, it will dispatch a task to generate them on-the-fly and wait for it.
    The generate_embedding_gpu_task is responsible for caching to Redis.
    Returns the AsyncResult for the predict_mask_gpu_task.
    """
    logger.info(f"[SAM_SERVICE] Requesting SAM prediction (box) for image {image_id}")
    
    embedding_data = get_image_embedding(image_id) # Check Redis first

    if not embedding_data:
        logger.info(f"[SAM_SERVICE] Embedding not found in Redis for {image_id}. Dispatching generation task.")
        if not image_path or not os.path.exists(image_path): # image_path is crucial here
            logger.error(f"[SAM_SERVICE] Image path '{image_path}' is invalid or does not exist. Cannot generate embeddings for {image_id}.")
            return None
        try:
            embedding_task_async_result = generate_embedding_gpu_task.delay(image_id=image_id, image_path=image_path)
            logger.info(f"[SAM_SERVICE] Dispatched embedding generation task {embedding_task_async_result.id} for {image_id}. Polling for cache...")

            max_wait_seconds = settings.SAM_EMBEDDING_GENERATION_TIMEOUT_SECONDS
            poll_interval_seconds = 1
            waited_seconds = 0
            while waited_seconds < max_wait_seconds:
                embedding_data = get_image_embedding(image_id)
                if embedding_data:
                    logger.info(f"[SAM_SERVICE] Embedding for {image_id} found in Redis after {waited_seconds}s polling.")
                    break
                time.sleep(poll_interval_seconds)
                waited_seconds += poll_interval_seconds
                if waited_seconds % 10 == 0:
                     logger.info(f"[SAM_SERVICE] Still waiting for embedding for {image_id} ({waited_seconds}/{max_wait_seconds}s)... Task ID: {embedding_task_async_result.id}")

            if not embedding_data:
                logger.error(f"[SAM_SERVICE] Embedding for {image_id} NOT found in Redis after {max_wait_seconds}s. Generation might have failed or timed out. Task ID: {embedding_task_async_result.id}")
                # No .get() call here
                return None
        except TimeoutError: 
            logger.error(f"[SAM_SERVICE] On-the-fly embedding generation timed out for {image_id}.")
            return None
        except Exception as e_embed_gen:
            logger.error(f"[SAM_SERVICE] Exception during on-the-fly embedding generation for {image_id}: {e_embed_gen}", exc_info=True)
            return None

    if not embedding_data: 
        logger.error(f"[SAM_SERVICE] No embedding data available for {image_id} for box prediction after all attempts.")
        return None

    if not all(k in embedding_data for k in ["features_serialized", "original_size_hw", "input_size_hw"]):
        logger.error(f"[SAM_SERVICE] Error: Embedding data for {image_id} (from cache) is incomplete for box prediction.")
        return None

    serialized_features = embedding_data["features_serialized"]
    original_size_hw = embedding_data["original_size_hw"]
    input_size_hw = embedding_data["input_size_hw"]

    try:
        task_result_async = predict_mask_gpu_task.delay(
            image_id=image_id,
            serialized_features=serialized_features,
            original_size_hw=original_size_hw,
            input_size_hw=input_size_hw,
            prompt_coords_xy=None,
            prompt_labels=None,
            box_coords_xyxy=list(box_coords),
            multimask_output=True
        )
        logger.info(f"[SAM_SERVICE] Dispatched GPU mask prediction task (box) for {image_id}: {task_result_async.id}")
        return task_result_async
    except Exception as e:
        logger.error(f"[SAM_SERVICE] Error dispatching GPU mask prediction task (box) for {image_id}: {e}", exc_info=True)
        return None

def clear_sam_cache(image_id: Optional[str] = None) -> None:
    """
    Clears SAM embedding cache from Redis.
    If image_id is provided, clears cache for that specific image.
    Otherwise, attempts to clear all SAM embedding keys (use with caution, might need specific pattern).
    """
    client = get_sam_redis_client()
    if not client:
        logger.error("Redis client not available in clear_sam_cache (via getter).")
        return

    if image_id:
        redis_key = _get_sam_embedding_redis_key(image_id)
        try:
            deleted_count = client.delete(redis_key)
            if deleted_count > 0:
                logger.info(f"Cleared SAM embedding cache from Redis for image_id: {image_id}")
            else:
                logger.info(f"No SAM embedding cache found in Redis for image_id: {image_id}")
        except redis.exceptions.RedisError as e:
            logger.error(f"Redis error deleting key {redis_key}: {e}", exc_info=True)
    else:
        # Clearing all SAM embeddings. This is a bit more complex with pattern matching.
        # A simple approach is to iterate and delete, but can be slow on large datasets.
        # For now, let's log a warning if this 'clear all' is used without a more robust pattern deletion.
        logger.warning("Clearing all SAM embeddings by iterating keys. This might be slow or incomplete if not all keys match 'sam_embedding:*'. Consider a more specific cleanup or Lua script for production.")
        count = 0
        try:
            for key in client.scan_iter(match=f"{_get_sam_embedding_redis_key('*')}"): # e.g., "sam_embedding:*"
                client.delete(key)
                count += 1
            logger.info(f"Cleared {count} SAM embedding caches from Redis using pattern scan.")
        except redis.exceptions.RedisError as e:
            logger.error(f"Redis error during pattern deletion of SAM embeddings: {e}", exc_info=True)

def get_model_status() -> Dict[str, Any]:
    """Returns the current status of the SAM model and device."""
    # Getting an exact count of cached embeddings from Redis can be done via SCAN
    # or by maintaining a separate counter if high accuracy and performance are needed.
    # For simplicity, we'll use scan_iter here, but acknowledge its performance implications.
    cached_embeddings_count = 0
    client = get_sam_redis_client()
    if client:
        try:
            # This can be slow if there are many keys.
            # Consider not calculating this on every call or using a more efficient method.
            # cached_embeddings_count = len(list(client.scan_iter(match=_get_sam_embedding_redis_key('*'))))
            # For now, to avoid potential performance hit on status check, let's return -1 or an estimate
            # Or, alternatively, query DBSIZE if Redis is dedicated or keys are namespaced well.
            # The plan does not strictly require this to be an exact real-time count from Redis.
            # Let's return 0 for now and note it needs a better solution if an accurate count is critical.
            # For now, let's try a quick DBSIZE if it's simple or stick to a placeholder
             pass # Placeholder: actual count might be too slow.
        except redis.exceptions.RedisError as e:
            logger.warning(f"Could not get exact SAM embedding count from Redis for status: {e}")
            cached_embeddings_count = -1 # Indicate error or unavailability
    else:
        cached_embeddings_count = -1 # Redis not available

    return {
        "model_type": settings.SAM_MODEL_TYPE,
        "checkpoint_path": os.path.join(BASE_DIR, settings.SAM_CHECKPOINT_PATH),
        "device": "gpu_worker",  # Now handled by GPU worker
        "is_loaded": True,  # Assume GPU worker has model loaded
        "redis_connected": client is not None and client.ping() if client else False,
        # "cached_embeddings_count": cached_embeddings_count # Re-evaluating how to best provide this
        "cached_embeddings_note": "Count from Redis TBD or via specific admin endpoint."
    }

# Example of how to ensure model is loaded on startup if needed by an app
# try:
#     _load_sam_model_and_predictor()
# except Exception as e:
#     print(f"Failed to pre-load SAM model on service import: {e}")
#     # Application can decide how to handle this (e.g., run in a degraded mode) 