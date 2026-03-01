import os
import cv2
import numpy as np
import torch
from segment_anything import sam_model_registry, SamPredictor
from typing import Optional, Tuple, Dict, Any, List
import logging
import json # For serialization of numpy arrays if needed

from app.core.config import get_settings, BASE_DIR
# Corrected import for celery_app from worker.py in the same directory
from .worker import celery_app
# Import for caching to Redis - REMOVED from top level to prevent circular import
# from app.services import sam_service

settings = get_settings()
logger = logging.getLogger(__name__)

# --- SAM Model Initialization for GPU Worker ---
# Global cache for the SAM model and predictor on this worker
_gpu_sam_model: Optional[Any] = None
_gpu_sam_predictor: Optional[SamPredictor] = None
_gpu_is_model_loaded = False
_gpu_device = "cuda" # This worker is designated for GPU

def _serialize_tensor(tensor: torch.Tensor) -> List:
    """Serializes a PyTorch tensor to a list for Celery message."""
    return tensor.cpu().numpy().tolist()

def _deserialize_tensor(serialized_tensor: List, device: str) -> torch.Tensor:
    """Deserializes a list back to a PyTorch tensor."""
    return torch.tensor(serialized_tensor).to(device)

def _serialize_mask(mask: np.ndarray) -> List[List[bool]]:
    """Serializes a NumPy boolean mask to a list of lists for Celery."""
    return mask.tolist()

def _deserialize_mask(serialized_mask: List[List[bool]]) -> np.ndarray:
    """Deserializes a list of lists back to a NumPy boolean mask."""
    return np.array(serialized_mask, dtype=bool)


def get_sam_predictor_on_gpu() -> SamPredictor:
    """
    Loads the SAM model and initializes the SamPredictor on GPU.
    This should be called by tasks running on the GPU worker.
    """
    global _gpu_sam_model, _gpu_sam_predictor, _gpu_is_model_loaded

    if _gpu_is_model_loaded and _gpu_sam_predictor:
        return _gpu_sam_predictor

    sam_model_type = settings.SAM_MODEL_TYPE
    sam_checkpoint_relative = settings.SAM_CHECKPOINT_PATH
    sam_checkpoint_abs = os.path.join(BASE_DIR, sam_checkpoint_relative)

    logger.info(f"[GPU_SAM_TASK] Attempting to load SAM model ({sam_model_type}) on {_gpu_device}...")
    if not os.path.exists(sam_checkpoint_abs):
        logger.error(f"SAM checkpoint not found at: {sam_checkpoint_abs}")
        raise FileNotFoundError(f"SAM checkpoint not found at: {sam_checkpoint_abs}")

    try:
        _gpu_sam_model = sam_model_registry[sam_model_type](checkpoint=sam_checkpoint_abs)
        _gpu_sam_model.to(device=_gpu_device)
        _gpu_sam_predictor = SamPredictor(_gpu_sam_model)
        _gpu_is_model_loaded = True
        logger.info(f"[GPU_SAM_TASK] SAM model ({sam_model_type}) and predictor loaded successfully on {_gpu_device}.")
        return _gpu_sam_predictor
    except Exception as e:
        logger.error(f"[GPU_SAM_TASK] ERROR loading SAM model or predictor on {_gpu_device}: {e}", exc_info=True)
        _gpu_sam_model = None
        _gpu_sam_predictor = None
        _gpu_is_model_loaded = False
        raise # Re-raise to fail the task

# Ensure model is loaded when worker starts (or on first task)
# Depending on Celery worker type (e.g., solo), this might be sufficient.
# For prefork, you might need a worker_process_init signal.
# For now, tasks will call get_sam_predictor_on_gpu() to ensure it's loaded.

@celery_app.task(name="gpu_sam_tasks.generate_embedding_gpu_task", ignore_result=True)
def generate_embedding_gpu_task(image_id: str, image_path: str) -> Optional[Dict[str, Any]]:
    """
    Celery task to generate SAM image embeddings on a GPU worker.
    Reads an image, computes embeddings, caches them to Redis.
    Result is not stored in Celery backend (due to ignore_result=True) for standard async execution.
    Returns a status dict in eager mode for testing, or None otherwise.
    """
    # --- LOCAL IMPORT TO BREAK CIRCULAR DEPENDENCY ---
    from app.services import sam_service
    # -------------------------------------------------
    
    logger.info(f"[GPU_SAM_TASK] generate_embedding_gpu_task started for image_id: {image_id}")
    try:
        predictor = get_sam_predictor_on_gpu()
        
        image_bgr = cv2.imread(image_path, cv2.IMREAD_COLOR)
        if image_bgr is None:
            logger.error(f"[GPU_SAM_TASK] Could not load image {image_path} for image_id: {image_id}")
            raise ValueError(f"Could not load image {image_path}")

        image_rgb = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2RGB)
        logger.info(f"[GPU_SAM_TASK] Setting image in predictor for image_id: {image_id}")
        predictor.set_image(image_rgb)

        features_tensor = predictor.features
        sam_original_size_hw = predictor.original_size 
        sam_input_size_hw = predictor.input_size     

        serialized_features = _serialize_tensor(features_tensor)

        logger.info(f"[GPU_SAM_TASK] Embeddings generated for image_id: {image_id}. SAM original size: {sam_original_size_hw}, SAM input size: {sam_input_size_hw}")
        
        embedding_data_to_cache = {
            "image_id": image_id, 
            "features_serialized": serialized_features,
            "original_size_hw": sam_original_size_hw,
            "input_size_hw": sam_input_size_hw
        }

        cache_success = sam_service.cache_image_embedding(
            image_id=image_id,
            embedding_data=embedding_data_to_cache,
            expiration_seconds=settings.SAM_EMBEDDING_CACHE_EXPIRATION_SECONDS
        )
        if cache_success:
            logger.info(f"[GPU_SAM_TASK] Successfully cached embedding for {image_id} to Redis.")
        else:
            logger.warning(f"[GPU_SAM_TASK] Failed to cache embedding for {image_id} to Redis. Service function reported failure.")
        
        # Check Celery app config for task_always_eager
        if celery_app.conf.get('task_always_eager', False):
            logger.debug(f"[GPU_SAM_TASK] Task running in EAGER mode for {image_id}. Returning status.")
            # In eager mode, the caller might expect some direct feedback or data.
            return {
                "status": "processed_and_attempted_cache_eager", 
                "image_id": image_id, 
                "cache_success": cache_success,
                # Optionally include embedding_data_to_cache if direct use in eager tests is desired
                # "embedding_data": embedding_data_to_cache 
            }
        
        # For standard async execution with ignore_result=True, no explicit return is strictly needed (or return None)
        return None

    except Exception as e:
        logger.error(f"[GPU_SAM_TASK] Error in generate_embedding_gpu_task for {image_id}: {e}", exc_info=True)
        # Re-raise the exception so Celery can mark the task as FAILED if not already handled by ignore_result behavior
        # With ignore_result=True, the worker might just log this and not store failure state in backend.
        # For robust error tracking even with ignore_result, custom error handling/logging here is key.
        raise 
    finally:
        if _gpu_device == "cuda":
            torch.cuda.empty_cache()
            logger.debug(f"[GPU_SAM_TASK] CUDA cache cleared for {image_id}")

@celery_app.task(name="gpu_sam_tasks.predict_mask_gpu_task")
def predict_mask_gpu_task(
    image_id: str, 
    serialized_features: List, 
    original_size_hw: Tuple[int, int], 
    input_size_hw: Tuple[int, int],    
    prompt_coords_xy: Optional[List[List[int]]] = None, # For point prompts
    prompt_labels: Optional[List[int]] = None,          # For point prompts
    box_coords_xyxy: Optional[List[int]] = None,        # For single box prompt (backward compatibility)
    batch_prompt_boxes: Optional[List[List[int]]] = None, # For batch box prompts
    multimask_output: bool = True
) -> Dict[str, Any]:
    """
    Celery task to predict masks using SAM on a GPU worker, given pre-computed embeddings.
    Supports both single box (box_coords_xyxy) and batch box (batch_prompt_boxes) prompts, as well as point prompts.
    """
    logger.info(f"[GPU_SAM_TASK] predict_mask_gpu_task started for image_id: {image_id}.")
    
    results_for_task = []

    try:
        predictor = get_sam_predictor_on_gpu()

        features_tensor = _deserialize_tensor(serialized_features, _gpu_device)
        
        predictor.features = features_tensor
        predictor.original_size = original_size_hw 
        predictor.input_size = input_size_hw    
        predictor.is_image_set = True 

        logger.info(f"[GPU_SAM_TASK] Predictor configured with pre-computed features for image_id: {image_id}")

        # Backward compatibility: if box_coords_xyxy is provided, treat as a batch of one
        if box_coords_xyxy is not None:
            logger.info(f"[GPU_SAM_TASK] Received single box_coords_xyxy for image {image_id}, converting to batch_prompt_boxes.")
            batch_prompt_boxes = [box_coords_xyxy]

        if batch_prompt_boxes:
            if not isinstance(batch_prompt_boxes, list) or not all(isinstance(box, list) and len(box) == 4 for box in batch_prompt_boxes):
                logger.error(f"[GPU_SAM_TASK] Invalid batch_prompt_boxes format for image {image_id}.")
                raise ValueError("batch_prompt_boxes must be a list of [xmin, ymin, xmax, ymax] lists.")
            
            num_boxes_to_process = len(batch_prompt_boxes)
            logger.info(f"[GPU_SAM_TASK] Iterating through {num_boxes_to_process} boxes for image {image_id}. Point prompts ignored. Multimask output per box will be False.")

            for i, single_box_coords_list in enumerate(batch_prompt_boxes):
                current_box_np = np.array([single_box_coords_list])
                
                try:
                    masks, scores, logits = predictor.predict(
                        point_coords=None,
                        point_labels=None,
                        box=current_box_np,
                        multimask_output=False
                    )
                    if masks.shape[0] == 1 and scores.shape[0] == 1:
                        best_mask_for_this_box = masks[0]
                        best_score_for_this_box = float(scores[0])
                        
                        serialized_mask = _serialize_mask(best_mask_for_this_box)
                        results_for_task.append({
                            "original_prompt_box_index": i,
                            "mask_serialized": serialized_mask,
                            "mask_shape_hw": best_mask_for_this_box.shape, 
                            "score": best_score_for_this_box
                        })
                        logger.debug(f"[GPU_SAM_TASK] Processed box {i+1}/{num_boxes_to_process} for image {image_id}. Score: {best_score_for_this_box:.4f}")
                    else:
                        logger.warning(f"[GPU_SAM_TASK] Unexpected output shape from SAM predict for box {i+1}/{num_boxes_to_process} (image {image_id}). Masks: {masks.shape}, Scores: {scores.shape}. Skipping box.")
                except Exception as e_box_predict:
                    logger.error(f"[GPU_SAM_TASK] Error predicting for box {i+1}/{num_boxes_to_process} (image {image_id}): {e_box_predict}", exc_info=True)
        elif prompt_coords_xy and prompt_labels:
            if len(prompt_coords_xy) != len(prompt_labels):
                logger.error(f"[GPU_SAM_TASK] Mismatch for point prompts image {image_id}.")
                raise ValueError("Number of point coordinates must match number of point labels.")
            
            point_coords_np = np.array(prompt_coords_xy)
            point_labels_np = np.array(prompt_labels)
            logger.info(f"[GPU_SAM_TASK] Using point prompts for image {image_id}: {point_coords_np.shape[0]} points. Multimask: {multimask_output}.")

            masks, scores, logits = predictor.predict(
                point_coords=point_coords_np,
                point_labels=point_labels_np,
                box=None,
                multimask_output=multimask_output
            )
            num_returned_masks = masks.shape[0]
            for i in range(num_returned_masks):
                if multimask_output:
                    best_mask_idx = np.argmax(scores)
                    final_mask = masks[best_mask_idx]
                    final_score = float(scores[best_mask_idx])
                    if i == 0:
                        serialized_mask = _serialize_mask(final_mask)
                        results_for_task.append({
                            "original_prompt_box_index": 0,
                            "mask_serialized": serialized_mask,
                            "mask_shape_hw": final_mask.shape,
                            "score": final_score
                        })
                    break
                else:
                    final_mask = masks[i]
                    final_score = float(scores[i])
                    serialized_mask = _serialize_mask(final_mask)
                    results_for_task.append({
                        "original_prompt_box_index": i, 
                        "mask_serialized": serialized_mask,
                        "mask_shape_hw": final_mask.shape,
                        "score": final_score
                    })
        else:
            logger.error(f"[GPU_SAM_TASK] No valid prompts provided for image {image_id}.")
            raise ValueError("No valid prompts provided.")

        if _gpu_device == "cuda":
            torch.cuda.empty_cache()

        logger.info(f"[GPU_SAM_TASK] Mask prediction processing complete for image_id: {image_id}. Generated {len(results_for_task)} masks.")

        return {
            "image_id": image_id,
            "batched_mask_results": results_for_task,
            "original_size_hw_echo": original_size_hw, 
            "input_size_hw_echo": input_size_hw 
        }

    except Exception as e:
        logger.error(f"[GPU_SAM_TASK] Error in predict_mask_gpu_task for image_id {image_id}: {e}", exc_info=True)
        raise 

# Example of how you might register these tasks if your celery_app is defined elsewhere
# from .celery_app import app as celery_app # Or however you import your Celery app instance
# celery_app.tasks.register(generate_embedding_gpu_task)
# celery_app.tasks.register(predict_mask_gpu_task)

logger.info("[GPU_SAM_TASK] Celery tasks for GPU SAM processing defined.") 