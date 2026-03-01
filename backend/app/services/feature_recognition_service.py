import cv2
import numpy as np
from typing import List, Tuple, Optional

from app.db import models # For Image and ImageTemplate type hinting if needed
from app.core.config import get_settings
from pathlib import Path
import logging

logger = logging.getLogger(__name__)
settings = get_settings()

class FeatureRecognitionService:
    def _load_image(self, image_path: str) -> Optional[np.ndarray]:
        """Loads an image from the given path."""
        try:
            # Construct the full path if a relative path is stored in DB
            # Assuming image_path from DB is relative to UPLOAD_DIR
            # This logic might need adjustment based on how paths are stored and accessed
            full_image_path = Path(settings.UPLOAD_DIR) / image_path
            if not full_image_path.exists():
                logger.error(f"Image file not found at {full_image_path}")
                return None
            
            img = cv2.imread(str(full_image_path), cv2.IMREAD_COLOR)
            if img is None:
                logger.error(f"Failed to load image from {full_image_path}")
                return None
            return img
        except Exception as e:
            logger.error(f"Error loading image {image_path}: {e}")
            return None

    def get_template_data_from_image_roi(
        self,
        source_image_model: models.Image,
        template_model: models.ImageTemplate
    ) -> Optional[np.ndarray]:
        """Loads the source image and crops the ROI to get template data."""
        source_image = self._load_image(source_image_model.path)
        if source_image is None:
            logger.error(f"Could not load source image {source_image_model.path} for template {template_model.id}")
            return None

        x = template_model.template_roi_x
        y = template_model.template_roi_y
        w = template_model.template_roi_width
        h = template_model.template_roi_height

        if not (0 <= x < source_image.shape[1] and \
                 0 <= y < source_image.shape[0] and \
                 x + w <= source_image.shape[1] and \
                 y + h <= source_image.shape[0] and w > 0 and h > 0):
            logger.error(f"Invalid ROI for template {template_model.id} on source image {source_image_model.id}. ROI: x={x}, y={y}, w={w}, h={h}. Image dims: {source_image.shape}")
            return None

        template_data = source_image[y : y + h, x : x + w]
        return template_data

    def find_matches(
        self,
        target_image_data: np.ndarray,
        template_data: np.ndarray,
        threshold: float = 0.8,
    ) -> List[Tuple[int, int, int, int, float]]:
        """
        Performs template matching and returns a list of match coordinates and confidence.
        Each match is (x_min, y_min, width, height, confidence_score).
        """
        if template_data is None or target_image_data is None:
            logger.warning("Template data or target image data is None. Cannot perform matching.")
            return []
        
        if template_data.shape[0] > target_image_data.shape[0] or \
           template_data.shape[1] > target_image_data.shape[1]:
            logger.warning("Template is larger than the target image. No matches possible.")
            return []

        # Convert images to grayscale if they are color (OpenCV matchTemplate works best with grayscale)
        # Or ensure they have the same number of channels.
        # For simplicity, let's assume they can be processed as is or convert to grayscale.
        if len(template_data.shape) == 3:
            template_gray = cv2.cvtColor(template_data, cv2.COLOR_BGR2GRAY)
        else:
            template_gray = template_data
        
        if len(target_image_data.shape) == 3:
            target_gray = cv2.cvtColor(target_image_data, cv2.COLOR_BGR2GRAY)
        else:
            target_gray = target_image_data

        result = cv2.matchTemplate(target_gray, template_gray, cv2.TM_CCOEFF_NORMED)
        
        # Get the template dimensions
        h, w = template_gray.shape[:2]
        
        matches = []
        # Iterate to find multiple matches if they don't overlap significantly
        # A common approach is to find the best match, add it, zero out the region, and repeat.
        # Or, more simply, use np.where for all matches above threshold and then apply Non-Maximal Suppression (NMS).
        
        loc = np.where(result >= threshold)
        scores = result[loc] # Get the scores for these locations
        
        # Store initial matches with their scores
        initial_matches = []
        for pt, score in zip(zip(*loc[::-1]), scores): # pt is (x, y) corresponding to top-left of match
            initial_matches.append((pt[0], pt[1], w, h, float(score)))

        # Apply Non-Maximal Suppression (NMS)
        # This is a simple NMS. More sophisticated versions exist.
        # Sort by score in descending order
        initial_matches.sort(key=lambda x: x[4], reverse=True)
        
        final_matches = []
        iou_threshold = 0.3 # Intersection over Union threshold for NMS

        while initial_matches:
            best_match = initial_matches.pop(0)
            final_matches.append(best_match)
            
            # Filter out other boxes that significantly overlap with the best_match
            remaining_matches = []
            for match in initial_matches:
                if self._calculate_iou(best_match, match) < iou_threshold:
                    remaining_matches.append(match)
            initial_matches = remaining_matches
            
        return final_matches

    def _calculate_iou(self, box1: Tuple[int, int, int, int, float], box2: Tuple[int, int, int, int, float]) -> float:
        """Calculate Intersection over Union (IoU) for two bounding boxes."""
        x1_tl, y1_tl, w1, h1, _ = box1
        x2_tl, y2_tl, w2, h2, _ = box2

        x1_br = x1_tl + w1
        y1_br = y1_tl + h1
        x2_br = x2_tl + w2
        y2_br = y2_tl + h2

        # Calculate the intersection area
        x_intersect_tl = max(x1_tl, x2_tl)
        y_intersect_tl = max(y1_tl, y2_tl)
        x_intersect_br = min(x1_br, x2_br)
        y_intersect_br = min(y1_br, y2_br)

        intersection_width = max(0, x_intersect_br - x_intersect_tl)
        intersection_height = max(0, y_intersect_br - y_intersect_tl)
        intersection_area = intersection_width * intersection_height

        # Calculate the union area
        area1 = w1 * h1
        area2 = w2 * h2
        union_area = area1 + area2 - intersection_area

        if union_area == 0:
            return 0.0

        iou = intersection_area / union_area
        return iou
