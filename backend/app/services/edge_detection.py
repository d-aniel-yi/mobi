import cv2
import numpy as np
import os
import logging
from ..core.config import get_settings, BASE_DIR
import torch
from typing import Optional

from segment_anything import sam_model_registry, SamPredictor, SamAutomaticMaskGenerator

logger = logging.getLogger(__name__)

settings = get_settings()
CACHE_DIR = os.path.join(BASE_DIR, settings.EDGE_CACHE_DIR)
SAM_MODEL_TYPE = settings.SAM_MODEL_TYPE
SAM_CHECKPOINT_RELATIVE = settings.SAM_CHECKPOINT_PATH
SAM_CHECKPOINT_ABS = os.path.join(BASE_DIR, SAM_CHECKPOINT_RELATIVE)
DEVICE = "cuda" if torch.cuda.is_available() else "cpu"

sam_predictor = None
USE_GPU = False
mask_generator = None

def load_sam_model():
    global sam_predictor, USE_GPU, mask_generator
    if DEVICE == "cuda":
        logger.info(f"CUDA (GPU) detected. Attempting to load SAM model ({SAM_MODEL_TYPE}) on GPU...")
        try:
            if not os.path.exists(SAM_CHECKPOINT_ABS):
                 raise FileNotFoundError(f"SAM checkpoint not found at absolute path: {SAM_CHECKPOINT_ABS}")
            logger.info(f"Loading SAM checkpoint from: {SAM_CHECKPOINT_ABS}")
            sam = sam_model_registry[SAM_MODEL_TYPE](checkpoint=SAM_CHECKPOINT_ABS)
            sam.to(device=DEVICE)
            sam_predictor = SamPredictor(sam)
            logger.info("Initializing SamAutomaticMaskGenerator from settings...")
            mask_generator = SamAutomaticMaskGenerator(
                model=sam,
                points_per_side=settings.SAM_POINTS_PER_SIDE,
                pred_iou_thresh=settings.SAM_PRED_IOU_THRESH,
                stability_score_thresh=settings.SAM_STABILITY_SCORE_THRESH,
                min_mask_region_area=settings.SAM_MIN_MASK_REGION_AREA
            )
            USE_GPU = True
            logger.info(f"SAM model ({SAM_MODEL_TYPE}) and Mask Generator loaded successfully on GPU.")
        except Exception as e:
            logger.error(f"ERROR loading SAM model or generator on GPU: {e}. Falling back to CPU Canny.")
            sam_predictor = None
            mask_generator = None
            USE_GPU = False
    else:
        logger.info("CUDA (GPU) not detected. Using CPU-based Canny for edge detection.")
        sam_predictor = None
        mask_generator = None
        USE_GPU = False

load_sam_model()

def get_or_compute_edge_map(image_id: int, image_path: str) -> np.ndarray | None:
    """
    Gets the highest priority edge map (SAM > Canny > Sobel) from cache if available,
    otherwise computes all available types, caches them, and returns the highest priority one.
    Uses SAM2 automatic mask generation if GPU and model are available.
    Applies configured preprocessing (resizing, denoising) before edge detection.
    Returns the edge map as a NumPy array or None if all methods fail.
    """
    os.makedirs(CACHE_DIR, exist_ok=True)
    cache_filename = f"{image_id}.npz"
    cache_filepath = os.path.join(CACHE_DIR, cache_filename)

    # 1. Check cache first (checking for maps in priority order)
    if os.path.exists(cache_filepath):
        try:
            with np.load(cache_filepath) as data:
                if 'sam_edges' in data and data['sam_edges'] is not None:
                    logger.info("Returning SAM edges from cache.")
                    return data['sam_edges']
                elif 'canny_edges' in data and data['canny_edges'] is not None:
                    logger.info("Returning Canny edges from cache.")
                    return data['canny_edges']
                elif 'sobel_edges' in data and data['sobel_edges'] is not None:
                    logger.info("Returning Sobel edges from cache.")
                    return data['sobel_edges']
                else:
                    logger.info(f"Cache file {cache_filepath} found but contains no valid edge maps. Recomputing.")

        except Exception as e:
            logger.error(f"Error loading cache file {cache_filepath}: {e}. Recomputing.")

    # 2. Cache MISS or load error: Compute
    logger.debug(f"Computing edge maps for image {image_id}...")
    try:
        # Load image
        image_bgr = cv2.imread(image_path, cv2.IMREAD_COLOR)
        if image_bgr is None:
            logger.error(f"Could not load image {image_path}")
            return None
        orig_h, orig_w = image_bgr.shape[:2]

        # --- Preprocessing Step ---
        processed_image_bgr = image_bgr.copy()
        resize_max_dim = settings.SAM_RESIZE_MAX_DIM
        denoise_kernel_size = settings.SAM_DENOISE_KERNEL_SIZE
        if resize_max_dim > 0:
            h, w = processed_image_bgr.shape[:2]
            if max(h, w) > resize_max_dim:
                if h > w:
                    new_h = resize_max_dim
                    new_w = int(w * (resize_max_dim / h))
                else:
                    new_w = resize_max_dim
                    new_h = int(h * (resize_max_dim / w))
                logger.info(f"Resizing image from {w}x{h} to {new_w}x{new_h} before SAM...")
                processed_image_bgr = cv2.resize(processed_image_bgr, (new_w, new_h), interpolation=cv2.INTER_AREA)
            else:
                logger.info("Image smaller than resize dimension, skipping resize.")

        if denoise_kernel_size > 0:
            if denoise_kernel_size % 2 == 1:
                logger.info(f"Applying Gaussian Blur (kernel: {denoise_kernel_size}x{denoise_kernel_size}) before SAM...")
                processed_image_bgr = cv2.GaussianBlur(processed_image_bgr, (denoise_kernel_size, denoise_kernel_size), 0)
            else:
                logger.warning(f"Configured denoise kernel size ({denoise_kernel_size}) is even. Skipping denoising. Must be odd.")

        # --- Compute All Edge Types ---
        sam_edges: np.ndarray | None = None
        canny_edges: np.ndarray | None = None
        sobel_edges: np.ndarray | None = None

        # --- SAM --- (If available)
        if USE_GPU and mask_generator:
            logger.info(f"Computing SAM edges...")
            try:
                image_rgb = cv2.cvtColor(processed_image_bgr, cv2.COLOR_BGR2RGB)
                raw_masks = mask_generator.generate(image_rgb)
                logger.info(f"Generated {len(raw_masks)} SAM masks.")
                sam_edges_processed = np.zeros(processed_image_bgr.shape[:2], dtype=np.uint8)
                if raw_masks:
                    for mask_data in raw_masks:
                        mask = mask_data['segmentation']
                        mask_uint8 = mask.astype(np.uint8) * 255
                        contours, _ = cv2.findContours(mask_uint8, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
                        cv2.drawContours(sam_edges_processed, contours, -1, (255), 1)
                sam_edges = sam_edges_processed # Store computed map (potentially resized)
            except Exception as e:
                logger.error(f"Error during SAM processing: {e}") # Log error but continue
        else:
            logger.info("Skipping SAM edges (GPU/Model not available).")

        # --- Canny ---
        logger.info("Computing Canny edges...")
        try:
            gray_processed = cv2.cvtColor(processed_image_bgr, cv2.COLOR_BGR2GRAY)
            blurred_for_canny = cv2.GaussianBlur(gray_processed, (5, 5), 0)
            # TODO: Make Canny thresholds configurable via settings?
            canny_edges_processed = cv2.Canny(blurred_for_canny, 40, 70)
            canny_edges = canny_edges_processed
        except Exception as e:
            logger.error(f"Error computing Canny edges: {e}")

        # --- Sobel ---
        logger.info("Computing Sobel edges...")
        try:
            gray_processed = cv2.cvtColor(processed_image_bgr, cv2.COLOR_BGR2GRAY)
            blurred_for_sobel = cv2.GaussianBlur(gray_processed, (3, 3), 0)
            sobelx = cv2.Sobel(blurred_for_sobel, cv2.CV_64F, 1, 0, ksize=3)
            sobely = cv2.Sobel(blurred_for_sobel, cv2.CV_64F, 0, 1, ksize=3)
            sobel_magnitude = np.sqrt(sobelx**2 + sobely**2)
            sobel_norm = cv2.normalize(sobel_magnitude, None, 0, 255, cv2.NORM_MINMAX)
            sobel_edges_processed = sobel_norm.astype(np.uint8)
            # Apply threshold to Sobel for consistency?
            _, sobel_edges_thresh = cv2.threshold(sobel_edges_processed, 40, 255, cv2.THRESH_BINARY)
            sobel_edges = sobel_edges_thresh
        except Exception as e:
            logger.error(f"Error computing Sobel edges: {e}")

        # --- Resize Edges Back to Original Size ---
        resized_maps = {}
        edge_maps_computed = {'sam': sam_edges, 'canny': canny_edges, 'sobel': sobel_edges}
        for key, edge_map in edge_maps_computed.items():
            if edge_map is not None:
                edge_h, edge_w = edge_map.shape[:2]
                if edge_h != orig_h or edge_w != orig_w:
                    logger.info(f"Resizing {key} edge map back to original size...")
                    resized_map = cv2.resize(edge_map, (orig_w, orig_h), interpolation=cv2.INTER_NEAREST)
                    resized_maps[key] = resized_map
                else:
                    resized_maps[key] = edge_map # Already correct size
            else:
                 resized_maps[key] = None # Keep None if failed

        # Prepare maps for saving (only non-None)
        maps_to_save = {f"{key}_edges": map_val for key, map_val in resized_maps.items() if map_val is not None}

        if not maps_to_save:
             logger.error("All edge detection methods failed.")
             return None

        # 3. Save to cache
        try:
            logger.info(f"Saving computed edge maps to cache: {list(maps_to_save.keys())}")
            # Use a temporary file and atomic rename
            temp_file_base = os.path.join(CACHE_DIR, f"{image_id}_temp")
            # np.savez_compressed saves with .npz extension automatically
            np.savez_compressed(temp_file_base, **maps_to_save)
            # Construct the actual temp file path saved by savez_compressed
            saved_temp_filepath = temp_file_base + ".npz"
            os.rename(saved_temp_filepath, cache_filepath)
        except Exception as e:
            logger.error(f"Error saving cache file {cache_filepath}: {e}")
            # Clean up temp file if rename failed
            saved_temp_filepath_cleanup = temp_file_base + ".npz"
            if os.path.exists(saved_temp_filepath_cleanup):
                try:
                    os.remove(saved_temp_filepath_cleanup)
                except Exception as remove_e:
                    logger.error(f"Error removing temporary cache file {saved_temp_filepath_cleanup}: {remove_e}")

        # 4. Return highest priority map that was successfully computed
        if resized_maps.get('sam') is not None:
             logger.info("Returning computed SAM edges.")
             return resized_maps['sam']
        elif resized_maps.get('canny') is not None:
             logger.info("Returning computed Canny edges.")
             return resized_maps['canny']
        elif resized_maps.get('sobel') is not None:
             logger.info("Returning computed Sobel edges.")
             return resized_maps['sobel']
        else:
             # Should have been caught by the check after resizing, but belt-and-suspenders
             return None

    except Exception as e:
        logger.error(f"Error during edge detection computation for image {image_id}: {e}")
        return None

def clear_edge_cache(image_id: int):
    """Removes the cache file for a specific image."""
    cache_filename = f"{image_id}.npz"
    cache_filepath = os.path.join(CACHE_DIR, cache_filename)
    if os.path.exists(cache_filepath):
        try:
            os.remove(cache_filepath)
        except Exception as e:
            logger.error(f"Error removing cache file {cache_filepath}: {e}") 