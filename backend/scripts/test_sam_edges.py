import cv2
import numpy as np
import torch
import os
import argparse
import sys
import logging
from segment_anything import sam_model_registry, SamAutomaticMaskGenerator

logger = logging.getLogger(__name__)

# Add backend root to sys.path to allow importing config
backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if backend_dir not in sys.path:
    sys.path.append(backend_dir)

try:
    # Assumes config.py is in backend/app/core
    from app.core.config import get_settings, BASE_DIR
except ImportError:
    logger.error("Could not import config. Ensure the script is run from the project root or backend directory,")
    logger.debug("or that the backend directory structure (app/core/config.py) is correct.")
    sys.exit(1)

def generate_sam_edges(
    image_path: str,
    model_type: str,
    checkpoint_path: str,
    points_per_side: int = 32,
    pred_iou_thresh: float = 0.88,
    stability_score_thresh: float = 0.95,
    min_mask_region_area: int = 0,
    resize_max_dim: int = 0,
    denoise_kernel_size: int = 0
) -> tuple[np.ndarray | None, np.ndarray | None, np.ndarray | None, np.ndarray | None, list | None]:
    """
    Loads an image, optionally resizes and denoises it, runs SAM Automatic Mask Generator,
    extracts edges, and returns the raw masks.

    Args:
        image_path (str): Path to the input image.
        model_type (str): SAM model type (e.g., 'vit_h').
        checkpoint_path (str): Path to the SAM model checkpoint.
        points_per_side (int): Grid points per side for automatic mask generation.
        pred_iou_thresh (float): Predicted IoU threshold for filtering masks.
        stability_score_thresh (float): Stability score threshold for filtering masks.
        min_mask_region_area (int): Minimum area in pixels for keeping masks.
        resize_max_dim (int): If > 0, resize image so longest side is this dimension before SAM.
        denoise_kernel_size (int): If > 0 (and odd), apply Gaussian Blur with this kernel size before SAM.

    Returns:
        tuple[np.ndarray | None, np.ndarray | None, np.ndarray | None, np.ndarray | None, list | None]:
            Original image (BGR), SAM edges, Canny edges, Sobel edges, raw SAM masks
            or (None, None, None, None, None) on failure.
    """
    # --- 1. Load Model ---
    device = "cuda" if torch.cuda.is_available() else "cpu"
    logger.debug(f"Using device: {device}")

    # Construct absolute checkpoint path if relative
    if not os.path.isabs(checkpoint_path):
         # Assumes the path in settings/args is relative to BASE_DIR (backend dir)
        abs_checkpoint_path = os.path.join(BASE_DIR, checkpoint_path)
    else:
        abs_checkpoint_path = checkpoint_path

    if not os.path.exists(abs_checkpoint_path):
        logger.debug(f"Error: Checkpoint file not found at {abs_checkpoint_path}")
        return None, None, None, None, None

    logger.debug(f"Loading SAM model ({model_type}) from: {abs_checkpoint_path}")
    try:
        sam = sam_model_registry[model_type](checkpoint=abs_checkpoint_path)
        sam.to(device=device)
        # Use tunable settings for mask generator
        logger.debug(f"Initializing SamAutomaticMaskGenerator with:")
        logger.debug(f"  points_per_side={points_per_side}")
        logger.debug(f"  pred_iou_thresh={pred_iou_thresh}")
        logger.debug(f"  stability_score_thresh={stability_score_thresh}")
        logger.debug(f"  min_mask_region_area={min_mask_region_area}")
        mask_generator = SamAutomaticMaskGenerator(
            model=sam,
            points_per_side=points_per_side,
            pred_iou_thresh=pred_iou_thresh,
            stability_score_thresh=stability_score_thresh,
            min_mask_region_area=min_mask_region_area
            # Add other parameters here if needed (e.g., box_nms_thresh, crop_n_layers)
        )
        logger.debug("SAM model loaded successfully.")
    except Exception as e:
        logger.error(f"Errorloading SAM model: {e}")
        return None, None, None, None, None

    # --- 2. Load Image & Preprocess ---
    logger.debug(f"Loading image: {image_path}")
    if not os.path.exists(image_path):
        logger.debug(f"Error: Input image not found at '{image_path}'")
        return None, None, None, None, None
    try:
        image_bgr = cv2.imread(image_path, cv2.IMREAD_COLOR)
        if image_bgr is None:
            logger.debug(f"Error: Could not load image from '{image_path}'. Check file format/integrity.")
            return None, None, None, None, None
        logger.debug(f"Original image loaded (Shape: {image_bgr.shape})")

        processed_image_bgr = image_bgr.copy()

        # --- Optional Resizing ---
        if resize_max_dim > 0:
            h, w = processed_image_bgr.shape[:2]
            if max(h, w) > resize_max_dim:
                if h > w:
                    new_h = resize_max_dim
                    new_w = int(w * (resize_max_dim / h))
                else:
                    new_w = resize_max_dim
                    new_h = int(h * (resize_max_dim / w))
                logger.debug(f"Resizing image from {w}x{h} to {new_w}x{new_h} before SAM...")
                processed_image_bgr = cv2.resize(processed_image_bgr, (new_w, new_h), interpolation=cv2.INTER_AREA)
            else:
                logger.debug("Image smaller than resize dimension, skipping resize.")

        # --- Optional Denoising ---
        if denoise_kernel_size > 0:
            if denoise_kernel_size % 2 == 1: # Kernel must be odd
                logger.debug(f"Applying Gaussian Blur (kernel: {denoise_kernel_size}x{denoise_kernel_size}) before SAM...")
                processed_image_bgr = cv2.GaussianBlur(processed_image_bgr, (denoise_kernel_size, denoise_kernel_size), 0)
            else:
                logger.warning(f"Denoise kernel size ({denoise_kernel_size}) is even. Skipping denoising. Kernel must be odd.")

        # SAM expects RGB format
        logger.debug("Converting processed image to RGB for SAM...")
        image_rgb = cv2.cvtColor(processed_image_bgr, cv2.COLOR_BGR2RGB)

    except Exception as e:
        logger.error(f"Errorloading/preprocessing image '{image_path}': {e}")
        return None, None, None, None, None

    # --- 3. Generate SAM Masks & Edges ---
    sam_edges = None
    raw_masks = []
    if mask_generator: # Only run SAM if generator loaded
        logger.debug("Generating SAM masks (this may take a while)...")
        try:
            raw_masks = mask_generator.generate(image_rgb)
            logger.debug(f"Generated {len(raw_masks)} masks.")
            # --- Process SAM Masks to Edges ---
            logger.debug("Processing SAM masks to edge map...")
            sam_edges = np.zeros(processed_image_bgr.shape[:2], dtype=np.uint8)
            if raw_masks:
                for mask_data in raw_masks:
                    mask = mask_data['segmentation']
                    mask_uint8 = mask.astype(np.uint8) * 255
                    contours, _ = cv2.findContours(mask_uint8, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
                    cv2.drawContours(sam_edges, contours, -1, (255), 1)
                logger.debug(f"SAM edge map created successfully from {len(raw_masks)} masks.")
            else:
                 logger.warning("SAM generated 0 masks. SAM edge map will be empty.")
        except Exception as e:
            logger.error(f"Errorduring SAM processing: {e}")
            # sam_edges remains None
    else:
        logger.debug("SAM Mask Generator not available, skipping SAM edge detection.")

    # --- 4. Generate Canny Edges ---
    logger.debug("Generating Canny edges...")
    try:
        # Use the *processed* image (potentially resized/denoised) for consistency?
        # Or use the original? Let's use processed for now.
        gray_processed = cv2.cvtColor(processed_image_bgr, cv2.COLOR_BGR2GRAY)
        # Apply blur *again* here? Or rely on pre-SAM blur? Let's apply blur for Canny specifically.
        blurred_for_canny = cv2.GaussianBlur(gray_processed, (5, 5), 0)
        # TODO: Make Canny thresholds configurable?
        low_threshold = 40
        high_threshold = 70
        canny_edges = cv2.Canny(blurred_for_canny, low_threshold, high_threshold)
        logger.debug(f"Canny edges created. Shape: {canny_edges.shape}")
    except Exception as e:
        logger.error(f"Errorgenerating Canny edges: {e}")
        canny_edges = None

    # --- 5. Generate Sobel Edges ---
    logger.debug("Generating Sobel edges...")
    try:
        gray_processed = cv2.cvtColor(processed_image_bgr, cv2.COLOR_BGR2GRAY)
        # Apply blur? Usually helpful for Sobel too.
        blurred_for_sobel = cv2.GaussianBlur(gray_processed, (3, 3), 0)
        # Sobel operators
        sobelx = cv2.Sobel(blurred_for_sobel, cv2.CV_64F, 1, 0, ksize=3)
        sobely = cv2.Sobel(blurred_for_sobel, cv2.CV_64F, 0, 1, ksize=3)
        # Combine gradient magnitude
        sobel_magnitude = np.sqrt(sobelx**2 + sobely**2)
        # Normalize and convert to uint8
        sobel_norm = cv2.normalize(sobel_magnitude, None, 0, 255, cv2.NORM_MINMAX)
        sobel_edges = sobel_norm.astype(np.uint8)
        # Optional: Apply a threshold to make it binary like Canny/SAM?
        # _, sobel_edges_thresh = cv2.threshold(sobel_edges, 50, 255, cv2.THRESH_BINARY)
        # sobel_edges = sobel_edges_thresh # Uncomment to use thresholded Sobel
        logger.debug(f"Sobel edges created. Shape: {sobel_edges.shape}")
    except Exception as e:
        logger.error(f"Errorgenerating Sobel edges: {e}")
        sobel_edges = None

    # --- 6. Resize Edges Back to Original (if needed) ---
    orig_h, orig_w = image_bgr.shape[:2]
    output_edges = {'sam': sam_edges, 'canny': canny_edges, 'sobel': sobel_edges}
    resized_edges = {}

    for key, edge_map in output_edges.items():
        if edge_map is not None:
            edge_h, edge_w = edge_map.shape[:2]
            if edge_h != orig_h or edge_w != orig_w:
                logger.debug(f"Resizing {key} edge map from {edge_w}x{edge_h} back to original {orig_w}x{orig_h}...")
                resized_map = cv2.resize(edge_map, (orig_w, orig_h), interpolation=cv2.INTER_NEAREST)
                resized_edges[key] = resized_map
            else:
                resized_edges[key] = edge_map # Already correct size
        else:
            resized_edges[key] = None # Keep as None if computation failed

    # Return original image and potentially resized edge maps
    return image_bgr, resized_edges.get('sam'), resized_edges.get('canny'), resized_edges.get('sobel'), raw_masks

def create_mask_visualization(image: np.ndarray, masks: list, alpha: float = 0.5) -> np.ndarray:
    """ Creates an overlay of masks on the image with random colors. """
    if not masks:
        return image.copy()

    overlay = image.copy()
    orig_h, orig_w = image.shape[:2]

    # Get the shape the masks were generated on (first mask's shape)
    mask_h, mask_w = masks[0]['segmentation'].shape

    # Determine if resizing happened
    resizing_occurred = (orig_h != mask_h or orig_w != mask_w)

    for mask_data in masks:
        mask = mask_data['segmentation']

        # --- Scale mask back up if resizing occurred ---
        if resizing_occurred:
            mask_full_size = cv2.resize(mask.astype(np.uint8), (orig_w, orig_h), interpolation=cv2.INTER_NEAREST).astype(bool)
        else:
            mask_full_size = mask
        # --- End Scaling ---

        color = np.random.randint(0, 256, size=3, dtype=np.uint8)
        colored_mask_area = np.zeros((orig_h, orig_w, 3), dtype=np.uint8)
        colored_mask_area[mask_full_size] = color # Use scaled mask
        overlay[mask_full_size] = cv2.addWeighted(overlay[mask_full_size], 1 - alpha, colored_mask_area[mask_full_size], alpha, 0)

    return overlay

def create_combined_edge_overlay(shape: tuple, sam_edges: np.ndarray | None, canny_edges: np.ndarray | None, sobel_edges: np.ndarray | None) -> np.ndarray:
    """ Creates an overlay image with different colors for each edge type. """
    h, w = shape[:2]
    combined_overlay = np.zeros((h, w, 3), dtype=np.uint8)

    # Assign colors (BGR)
    sam_color_channel = 0 # Blue
    canny_color_channel = 1 # Green
    sobel_color_channel = 2 # Red

    logger.debug("Creating combined edge overlay...")
    if sam_edges is not None:
        logger.debug("Adding SAM edges (Blue)")
        combined_overlay[sam_edges > 0, sam_color_channel] = 255
    if canny_edges is not None:
        logger.debug("Adding Canny edges (Green)")
        combined_overlay[canny_edges > 0, canny_color_channel] = 255
    if sobel_edges is not None:
        logger.debug("Adding Sobel edges (Red)")
        # Sobel might be grayscale, threshold it first for clarity?
        _, sobel_binary = cv2.threshold(sobel_edges, 40, 255, cv2.THRESH_BINARY)
        combined_overlay[sobel_binary > 0, sobel_color_channel] = 255
        # Or add proportionally? For now, binary threshold is clearer.

    logger.debug("Combined edge overlay created.")
    return combined_overlay

if __name__ == "__main__":
    # Get settings to use defaults from .env if args aren't provided
    settings = get_settings()

    parser = argparse.ArgumentParser(description="Test SAM Automatic Mask Generation for edge detection with tunable parameters.")
    parser.add_argument("image_path", help="Path to the input image file.")
    parser.add_argument("--model_type", default=settings.SAM_MODEL_TYPE,
                        help=f"SAM model type (e.g., 'vit_h', 'vit_l', 'vit_b'). Default: {settings.SAM_MODEL_TYPE}")
    parser.add_argument("--checkpoint", default=settings.SAM_CHECKPOINT_PATH,
                        help=f"Path to the SAM model checkpoint file (relative to backend dir or absolute). Default: Value from .env")
    parser.add_argument("-o", "--output", help="Optional path to save the resulting edge map image instead of displaying it.")

    # Add arguments for generator parameters
    parser.add_argument("--pps", type=int, default=32,
                        help="Points per side for the mask generator grid (default: 32).")
    parser.add_argument("--iou", type=float, default=0.88,
                        help="Predicted IoU threshold for filtering masks (default: 0.88).")
    parser.add_argument("--stab", type=float, default=0.95,
                        help="Stability score threshold for filtering masks (default: 0.95).")
    parser.add_argument("--area", type=int, default=0,
                        help="Minimum mask region area in pixels (default: 0).")

    # Add arguments for preprocessing
    parser.add_argument("--resize", type=int, default=0,
                        help="Resize image's longest side to this dimension before SAM (0=no resize, default: 0).")
    parser.add_argument("--denoise", type=int, default=0,
                        help="Apply Gaussian Blur with this kernel size before SAM (odd number, 0=no blur, default: 0).")

    args = parser.parse_args()

    # --- Run Generation ---
    # Capture all edge maps
    original_image, sam_edge_map, canny_edge_map, sobel_edge_map, raw_masks = generate_sam_edges(
        args.image_path,
        args.model_type,
        args.checkpoint,
        points_per_side=args.pps,
        pred_iou_thresh=args.iou,
        stability_score_thresh=args.stab,
        min_mask_region_area=args.area,
        resize_max_dim=args.resize,
        denoise_kernel_size=args.denoise
    )

    # --- Output ---
    # Check if at least original image is available
    if original_image is not None:
        # --- Create Mask Visualization ---
        mask_overlay_image = None
        if raw_masks is not None:
            logger.debug("Creating mask visualization (on original image size)...")
            mask_overlay_image = create_mask_visualization(original_image, raw_masks, alpha=0.6)
            logger.debug("Mask visualization created.")
        else:
            logger.debug("Skipping mask visualization (no raw SAM masks).")
            mask_overlay_image = original_image.copy() # Use a copy for consistent display stacking

        # --- Create Combined Edge Overlay ---
        combined_edge_image = create_combined_edge_overlay(
            original_image.shape,
            sam_edge_map,
            canny_edge_map,
            sobel_edge_map
        )

        # --- Save/Display Logic ---
        if args.output:
             # Create a dictionary of maps to save
            maps_to_save = {
                'sam': sam_edge_map,
                'canny': canny_edge_map,
                'sobel': sobel_edge_map,
                'masks': mask_overlay_image,
                'combined': combined_edge_image # Add combined map
            }
            base, ext = os.path.splitext(args.output)
            for key, edge_map in maps_to_save.items():
                if edge_map is not None:
                    output_path = f"{base}_{key}{ext}"
                    try:
                        cv2.imwrite(output_path, edge_map)
                        logger.debug(f"{key.capitalize()} map saved successfully to: {output_path}")
                    except Exception as e:
                        logger.error(f"Errorsaving {key} map to '{output_path}': {e}")
                else:
                     logger.debug(f"Skipping save for {key} map (not computed).")

        else:
            logger.debug("Displaying Original, SAM Masks, Combined Edges. Press any key...")

            # Prepare display images list: Original, Masks, Combined
            display_images = [original_image, mask_overlay_image, combined_edge_image]

            # Resize all images for consistent display
            max_display_height = 800
            orig_h, orig_w = original_image.shape[:2]
            if orig_h > max_display_height:
                scale = max_display_height / orig_h
                display_w = int(orig_w * scale)
                display_h = max_display_height
            else:
                display_w = orig_w
                display_h = orig_h

            resized_display_images = [cv2.resize(img, (display_w, display_h)) for img in display_images]

            # Stack and show
            if len(resized_display_images) == 3:
                 combined_display = np.hstack(resized_display_images)
                 # Update window title
                 cv2.imshow('Original | SAM Masks | Combined Edges (SAM=B, Canny=G, Sobel=R)', combined_display)
                 cv2.waitKey(0)
                 cv2.destroyAllWindows()
            else:
                 logger.debug("Could not prepare all images for display.")

    else:
        logger.debug("Image loading failed.")
        sys.exit(1)

    sys.exit(0) 