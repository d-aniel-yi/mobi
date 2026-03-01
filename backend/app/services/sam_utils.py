import logging
import cv2
import numpy as np
from typing import List, Tuple, Dict

logger = logging.getLogger(__name__)

def _convert_mask_to_polygon_and_scale(
    mask_np: np.ndarray, 
    original_image_size_hw: Tuple[int, int], # Target original image dimensions (height, width)
    sam_input_image_size_hw: Tuple[int, int], # SAM model's input dimensions for this mask (height, width)
    contour_approximation_epsilon_factor: float = 0.005 # Factor of arc length for approxPolyDP
) -> List[Dict[str, float]]:
    """
    Converts a binary SAM mask to a polygon, simplifies it, and scales it to original image dimensions.

    Args:
        mask_np: NumPy array (boolean or uint8) representing the mask. SAM outputs boolean.
        original_image_size_hw: Tuple (height, width) of the original image.
        sam_input_image_size_hw: Tuple (height, width) of the image as it was fed into SAM.
                                   The mask_np coordinates are relative to this size.
        contour_approximation_epsilon_factor: Factor to determine epsilon for cv2.approxPolyDP.
                                              Multiplied by contour arc length.

    Returns:
        A list of points (dicts with "x", "y") representing the scaled polygon,
        or an empty list if no valid polygon could be generated.
    """
    if mask_np is None or mask_np.size == 0:
        logger.warning("_convert_mask_to_polygon_and_scale: Input mask is empty.")
        return []

    # Ensure mask is uint8 for findContours
    if mask_np.dtype == bool:
        mask_uint8 = mask_np.astype(np.uint8) * 255
    elif mask_np.dtype == np.uint8:
        mask_uint8 = mask_np
    else:
        logger.warning(f"_convert_mask_to_polygon_and_scale: Unsupported mask dtype {mask_np.dtype}. Converting to uint8.")
        mask_uint8 = (mask_np > 0).astype(np.uint8) * 255 # General case for other numeric types

    contours, hierarchy = cv2.findContours(mask_uint8, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

    if not contours:
        logger.info("_convert_mask_to_polygon_and_scale: No contours found in mask.")
        return []

    # Select the largest contour by area
    largest_contour = max(contours, key=cv2.contourArea)
    if cv2.contourArea(largest_contour) < 1: # Ignore tiny contours
        logger.info("_convert_mask_to_polygon_and_scale: Largest contour is too small.")
        return []

    # Approximate the contour
    epsilon = contour_approximation_epsilon_factor * cv2.arcLength(largest_contour, True)
    approximated_polygon = cv2.approxPolyDP(largest_contour, epsilon, True)

    # The points from approximated_polygon are already in the original_image_size_hw coordinate system.
    # No further scaling is needed here as mask_np itself is at original_image_size_hw resolution.
    # The sam_input_image_size_hw was for SAM's internal processing, but masks are transformed back.

    # Convert points to the required format: List[Dict[str, float]]
    output_polygon_points = []
    for point_array in approximated_polygon:
        # point_array is like [[x, y]]
        x, y = point_array[0]
        output_polygon_points.append({"x": float(x), "y": float(y)})

    if len(output_polygon_points) < 3: # A valid polygon needs at least 3 points
        logger.info(f"_convert_mask_to_polygon_and_scale: Polygon after approximation has less than 3 points ({len(output_polygon_points)}).")
        return []
        
    logger.info(f"_convert_mask_to_polygon_and_scale: Successfully converted mask to {len(output_polygon_points)}-point polygon.")
    return output_polygon_points 