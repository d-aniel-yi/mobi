import cv2
import os
import numpy as np
import shutil # Added for backup

from typing import Tuple, Optional # Needed for type hinting
import logging # Add logger

# Import the geometry helper
from app.services.path_optimization.geometry_utils import calculate_rotation_params 

logger = logging.getLogger(__name__) # Add logger

class ImageProcessor:
    """Handles direct image file transformations."""

    async def _backup_image(self, image_path: str) -> bool:
        """
        Create a backup of an image before processing.
        (Moved from image_processing.py)
        """
        try:
            backup_path = f"{image_path}.original"
            if os.path.exists(backup_path):
                return True # Don't overwrite existing original backup
            shutil.copy2(image_path, backup_path)
            logger.debug(f"Created backup of {image_path} to {backup_path}")
            return True
        except Exception as e:
            logger.error(f"Error creating image backup for {image_path}: {str(e)}")
            return False

    def _core_auto_adjust_contrast_brightness(self, image: np.ndarray) -> np.ndarray:
        """
        Automatically adjust contrast and brightness of an image using CLAHE.
        (Moved from core_algorithms.py)
        """
        if len(image.shape) == 2 or (len(image.shape) == 3 and image.shape[2] == 1):
            clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
            enhanced = clahe.apply(image if len(image.shape) == 2 else image[:,:,0])
            if len(image.shape) == 2:
                return enhanced
            else:
                return enhanced.reshape((*enhanced.shape, 1))
        else:
            lab = cv2.cvtColor(image, cv2.COLOR_BGR2LAB)
            l_channel, a, b = cv2.split(lab)
            clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
            cl = clahe.apply(l_channel)
            merged = cv2.merge((cl, a, b))
            enhanced = cv2.cvtColor(merged, cv2.COLOR_LAB2BGR)
            return enhanced

    def _core_manual_adjust_contrast_brightness(self, image: np.ndarray, brightness: float, contrast: float) -> np.ndarray:
        """
        Manually adjust contrast and brightness of an image.
        (Moved from core_algorithms.py)
        """
        brightness_factor = brightness * 2.55
        contrast_factor = (contrast + 100) / 100
        adjusted = cv2.convertScaleAbs(image, alpha=contrast_factor, beta=brightness_factor)
        return adjusted

    def _core_apply_filter(
        self,
        image: np.ndarray,
        filter_type: str,
        kernel_size: int
    ) -> np.ndarray:
        """
        Apply a filter to an image.
        (Moved from core_algorithms.py)
        """
        if filter_type == "blur":
            return cv2.blur(image, (kernel_size, kernel_size))
        elif filter_type == "gaussian":
            # Ensure kernel size is odd for GaussianBlur
            if kernel_size % 2 == 0:
                kernel_size += 1
            return cv2.GaussianBlur(image, (kernel_size, kernel_size), 0)
        elif filter_type == "median":
            # Ensure kernel size is odd for medianBlur
            if kernel_size % 2 == 0:
                kernel_size += 1
            return cv2.medianBlur(image, kernel_size)
        else:
            raise ValueError(f"Unsupported filter type: {filter_type}")

    def _core_detect_edges(
        self,
        image: np.ndarray,
        method: str,
        threshold1: int = 100,
        threshold2: int = 200
    ) -> np.ndarray:
        """
        Apply edge detection to an image.
        (Moved from core_algorithms.py)
        """
        if len(image.shape) > 2 and image.shape[2] > 1:
            gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
        else:
            gray = image

        if method == "canny":
            img_blur = cv2.GaussianBlur(gray, (5, 5), 0) # Blur usually helps Canny
            edges = cv2.Canny(img_blur, threshold1, threshold2)
            # Return grayscale edges directly for preview, main func handles BGR conversion if needed
            return edges
        elif method == "sobel":
            sobel_x = cv2.Sobel(gray, cv2.CV_64F, 1, 0, ksize=3)
            sobel_y = cv2.Sobel(gray, cv2.CV_64F, 0, 1, ksize=3)
            sobel_combined = cv2.magnitude(sobel_x, sobel_y)
            sobel_combined = cv2.convertScaleAbs(sobel_combined)
            return sobel_combined
        elif method == "laplacian":
            laplacian = cv2.Laplacian(gray, cv2.CV_64F)
            laplacian = cv2.convertScaleAbs(laplacian)
            return laplacian
        else:
            raise ValueError(f"Unsupported edge detection method: {method}")

    def _core_resize_image(
        self,
        image: np.ndarray,
        target_width: Optional[int] = None,
        target_height: Optional[int] = None,
        maintain_aspect_ratio: bool = True
    ) -> np.ndarray:
        """
        Resize an image to target dimensions.
        (Moved from core_algorithms.py)
        """
        if target_width is None and target_height is None:
            return image
        h, w = image.shape[:2]
        aspect_ratio = w / h
        if maintain_aspect_ratio:
            if target_width is None:
                target_width = int(target_height * aspect_ratio)
            elif target_height is None:
                target_height = int(target_width / aspect_ratio)
            else:
                width_ratio = target_width / w
                height_ratio = target_height / h
                if width_ratio < height_ratio:
                    target_height = int(target_width / aspect_ratio)
                else:
                    target_width = int(target_height * aspect_ratio)
        target_width = max(1, target_width)
        target_height = max(1, target_height)
        return cv2.resize(image, (target_width, target_height), interpolation=cv2.INTER_AREA)

    def _core_apply_threshold(
        self,
        image: np.ndarray,
        threshold_value: int = 128,
        max_value: int = 255,
        threshold_type: int = cv2.THRESH_BINARY
    ) -> np.ndarray:
        """
        Apply thresholding to an image.
        (Moved from core_algorithms.py)
        """
        if len(image.shape) > 2 and image.shape[2] > 1:
            gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
        else:
            gray = image
        _, thresholded = cv2.threshold(gray, threshold_value, max_value, threshold_type)
        if len(image.shape) > 2 and image.shape[2] > 1:
            result = cv2.cvtColor(thresholded, cv2.COLOR_GRAY2BGR)
        else:
            result = thresholded
        return result

    async def _restore_image_from_backup(self, image_path: str) -> bool:
        """
        Restore an image from its backup.
        (Moved from image_processing.py)
        """
        try:
            backup_path = f"{image_path}.original"
            if not os.path.exists(backup_path):
                logger.warning(f"No backup found at {backup_path} to restore for {image_path}")
                return False
            shutil.copy2(backup_path, image_path)
            logger.info(f"Restored {image_path} from backup {backup_path}")
            return True
        except Exception as e:
            logger.error(f"Error restoring image {image_path} from backup: {e}")
            return False

    async def adjust_image(
        self,
        image_path: str,
        auto_adjust: bool = True,
        brightness: float = 0,
        contrast: float = 0
    ) -> bool:
        """
        Applies brightness/contrast adjustment directly to an image file.

        Args:
            image_path: The full path to the image file.
            auto_adjust: Whether to use automatic adjustment (CLAHE).
            brightness: Manual brightness adjustment value (-100 to 100).
            contrast: Manual contrast adjustment value (-100 to 100).

        Returns:
            True if the operation was successful, False otherwise.
        """
        try:
            if not os.path.exists(image_path):
                logger.error(f"Adjust Image Error: File not found at {image_path}")
                return False

            # Backup the image before processing
            if not await self._backup_image(image_path):
                logger.warning(f"Could not create backup for {image_path}, proceeding without backup.")

            # Read the image
            img = cv2.imread(image_path)
            if img is None:
                logger.error(f"Adjust Image Error: Failed to read image: {image_path}")
                return False

            # Apply the appropriate core logic
            if auto_adjust:
                logger.info(f"[ImageProcessor] Applying auto adjust to {image_path}")
                adjusted_img = self._core_auto_adjust_contrast_brightness(img)
            else:
                logger.info(f"[ImageProcessor] Applying manual adjust (B:{brightness}, C:{contrast}) to {image_path}")
                adjusted_img = self._core_manual_adjust_contrast_brightness(img, brightness, contrast)

            # Save the adjusted image (overwrite original)
            params = []
            if image_path.lower().endswith(('.tif', '.tiff')):
                params = [cv2.IMWRITE_TIFF_COMPRESSION, 1] # No compression
            success = cv2.imwrite(image_path, adjusted_img, params)

            if not success:
                logger.error(f"Adjust Image Error: Failed writing adjusted image to {image_path}")
                return False

            logger.info(f"[ImageProcessor] Successfully adjusted and saved {image_path}")
            return True
        except Exception as e:
            logger.error(f"Error during image adjustment for {image_path}: {str(e)}", exc_info=True)
            return False

    async def rotate_image(
        self,
        original_read_path: str,
        current_save_path: str,
        target_angle: float,
        orig_w: int,
        orig_h: int
    ) -> Tuple[Optional[Tuple[int, int]], bool]:
        """
        Rotates an image based on the original file, saving to the current path.
        Uses geometry_utils to calculate dimensions and transformation matrix.
        """
        try:
            logger.info(f"[ImageProcessor] Reading ORIGINAL image from: {original_read_path}")
            img = cv2.imread(original_read_path, cv2.IMREAD_UNCHANGED)
            if img is None:
                raise ValueError(f"Could not read ORIGINAL image file: {original_read_path}")

            # Calculate final dimensions and transformation matrix using geometry_utils
            logger.info(f"[ImageProcessor] Calculating rotation params for angle {target_angle}")
            (final_w, final_h), M = calculate_rotation_params(orig_w, orig_h, target_angle)
            logger.info(f"[ImageProcessor] Calculated rotation - New Dims: {final_w}x{final_h}, Matrix:\n{M}")

            # Determine border value based on image channels
            if len(img.shape) == 3 and img.shape[2] == 4: # RGBA
                 border_value = (0, 0, 0, 0)
            else: # RGB or Grayscale
                border_value = (255, 255, 255)

            # Perform the rotation using the calculated matrix and dimensions
            rotated_img = cv2.warpAffine(img, M, (final_w, final_h), borderMode=cv2.BORDER_CONSTANT, borderValue=border_value)
            logger.info(f"[ImageProcessor] Rotation applied.")

            # Save the rotated image (overwrite current file)
            logger.info(f"[ImageProcessor] Saving rotated image to CURRENT path: {current_save_path}")
            params = []
            if current_save_path.lower().endswith(('.tif', '.tiff')):
                params = [cv2.IMWRITE_TIFF_COMPRESSION, 1] # 1 = No compression
                
            success = cv2.imwrite(current_save_path, rotated_img, params)
            if not success:
                raise ValueError(f"Failed to save rotated image: {current_save_path}")
            logger.info(f"[ImageProcessor] Overwrote image file at: {current_save_path}")

            return (final_w, final_h), True

        except Exception as e:
            logger.error(f"[ImageProcessor] Error during rotation for original {original_read_path}: {e}", exc_info=True)
            return None, False

    async def crop_image(
        self,
        image_path: str, # Path to the image to crop (and overwrite)
        x: int,
        y: int,
        width: int,
        height: int
    ) -> Tuple[Optional[Tuple[int, int]], bool]:
        """
        Crops an image in place based on provided coordinates.
        
        Args:
            image_path: Path to the image file to be cropped.
            x, y: Top-left coordinates of the crop rectangle.
            width, height: Dimensions of the crop rectangle.
            
        Returns:
            A tuple containing:
              - (new_width, new_height) if successful, None otherwise.
              - Boolean indicating success status.
        """
        try:
            logger.info(f"[ImageProcessor] Cropping image: {image_path} with params x={x}, y={y}, w={width}, h={height}")
            # 1. Read image
            img = cv2.imread(image_path, cv2.IMREAD_UNCHANGED)
            if img is None:
                raise ValueError(f"Failed to read image file for cropping: {image_path}")
            original_height, original_width = img.shape[:2]
            logger.info(f"[ImageProcessor] Image read successfully. Original dims: {original_width}x{original_height}")
            
            # 2. Validate crop parameters (basic checks, more can be added)
            if x < 0 or y < 0 or width <= 0 or height <= 0:
                raise ValueError("Invalid crop dimensions: x, y non-negative; width, height positive.")
            if x + width > original_width or y + height > original_height:
                raise ValueError("Crop area exceeds image boundaries.")

            # 3. Apply cropping
            cropped_img = img[y:y+height, x:x+width]
            new_height, new_width = cropped_img.shape[:2]
            logger.info(f"[ImageProcessor] Image cropped successfully. New dims: {new_width}x{new_height}")

            # 4. Overwrite image file
            params = []
            if image_path.lower().endswith(('.tif', '.tiff')):
                params = [cv2.IMWRITE_TIFF_COMPRESSION, 1]
            success = cv2.imwrite(image_path, cropped_img, params)
            if not success:
                raise IOError(f"cv2.imwrite failed to save cropped image to {image_path}")
            logger.info(f"[ImageProcessor] Cropped image saved to {image_path}.")

            return (new_width, new_height), True

        except ValueError as ve:
            logger.error(f"[ImageProcessor] Crop validation error for {image_path}: {ve}")
            return None, False
        except Exception as e:
            logger.error(f"[ImageProcessor] Error during cropping for {image_path}: {e}", exc_info=True)
            return None, False

    async def scale_image(
        self,
        image_path: str,
        scale_factor: float,
        interpolation: str = 'bilinear'
    ) -> Tuple[Optional[Tuple[int, int]], bool]:
        """
        Scales an image in place.
        
        Args:
            image_path: Path to the image file to scale.
            scale_factor: Scaling factor.
            interpolation: Interpolation method ('nearest', 'bilinear', 'bicubic', 'lanczos').
            
        Returns:
            A tuple containing:
              - (new_width, new_height) if successful, None otherwise.
              - Boolean indicating success status.
        """
        try:
            logger.info(f"[ImageProcessor] Scaling image: {image_path} by factor {scale_factor} using {interpolation}")
            # 1. Read image
            img = cv2.imread(image_path, cv2.IMREAD_UNCHANGED)
            if img is None:
                raise ValueError(f"Failed to read image file for scaling: {image_path}")
                
            # 2. Map interpolation string to OpenCV constant
            interpolation_map = {
                'nearest': cv2.INTER_NEAREST,
                'bilinear': cv2.INTER_LINEAR,
                'bicubic': cv2.INTER_CUBIC,
                'lanczos': cv2.INTER_LANCZOS4
            }
            cv2_interpolation = interpolation_map.get(interpolation.lower(), cv2.INTER_LINEAR)
            
            # 3. Calculate new dimensions
            height, width = img.shape[:2]
            new_width = int(width * scale_factor)
            new_height = int(height * scale_factor)
            
            # Prevent scaling to zero dimensions
            if new_width <= 0 or new_height <= 0:
                raise ValueError(f"Invalid scale factor ({scale_factor}) results in zero dimensions.")
            
            # 4. Resize the image
            resized_img = cv2.resize(img, (new_width, new_height), interpolation=cv2_interpolation)
            logger.info(f"[ImageProcessor] Image scaled successfully. New dims: {new_width}x{new_height}")

            # 5. Overwrite image file
            params = []
            if image_path.lower().endswith(('.tif', '.tiff')):
                params = [cv2.IMWRITE_TIFF_COMPRESSION, 1]
            save_result = cv2.imwrite(image_path, resized_img, params)
            if not save_result:
                raise ValueError(f"Failed to save scaled image to {image_path}")
            logger.info(f"[ImageProcessor] Scaled image saved to {image_path}.")

            return (new_width, new_height), True

        except ValueError as ve:
            logger.error(f"[ImageProcessor] Scale validation error for {image_path}: {ve}")
            return None, False
        except Exception as e:
            logger.error(f"[ImageProcessor] Error during scaling for {image_path}: {e}", exc_info=True)
            return None, False

    async def filter_image(
        self,
        image_path: str,
        filter_type: str, # 'blur', 'gaussian', 'median'
        kernel_size: int # Must be odd and > 0 for gaussian/median
    ) -> bool:
        """
        Applies a filter to an image in place.

        Args:
            image_path: Path to the image file to filter.
            filter_type: The type of filter ('blur', 'gaussian', 'median').
            kernel_size: The kernel size for the filter.

        Returns:
            True if successful, False otherwise.
        """
        try:
            logger.info(f"[ImageProcessor] Filtering image: {image_path} with type {filter_type} and kernel {kernel_size}")
            # 1. Load Image
            img = cv2.imread(image_path)
            if img is None:
                raise ValueError(f"Failed to load image for filtering: {image_path}")

            # Backup
            if not await self._backup_image(image_path):
                logger.warning(f"Could not create backup for {image_path}, proceeding without backup.")

            # 2. Validate parameters (Basic checks, core handles kernel size adjustment)
            if filter_type not in ['blur', 'gaussian', 'median']:
                 raise ValueError(f"Invalid filter type: {filter_type}")
            if kernel_size <= 0:
                raise ValueError("Kernel size must be positive.")

            # 3. Apply Filter using core method
            processed_img = self._core_apply_filter(img, filter_type, kernel_size)
            logger.info(f"[ImageProcessor] Filter {filter_type} applied.")

            # 4. Overwrite Original Image
            params = []
            if image_path.lower().endswith(('.tif', '.tiff')):
                params = [cv2.IMWRITE_TIFF_COMPRESSION, 1]
            success = cv2.imwrite(image_path, processed_img, params)
            if not success:
                raise ValueError("Failed to save filtered image.")
            logger.info(f"[ImageProcessor] Filtered image saved to {image_path}.")

            return True

        except ValueError as ve:
            logger.error(f"[ImageProcessor] Filter validation error for {image_path}: {ve}")
            return False
        except Exception as e:
            logger.error(f"[ImageProcessor] Error during filtering for {image_path}: {e}", exc_info=True)
            return False

    async def detect_edges(
        self,
        image_path: str,
        method: str, # 'canny', 'sobel', 'laplacian'
        threshold1: int = 100, # Used for Canny
        threshold2: int = 200  # Used for Canny
    ) -> bool:
        """
        Applies edge detection to an image in place.
        
        Args:
            image_path: Path to the image file.
            method: The edge detection method ('canny', 'sobel', 'laplacian').
            threshold1: First threshold for Canny.
            threshold2: Second threshold for Canny.
            
        Returns:
            True if successful, False otherwise.
        """
        try:
            logger.info(f"[ImageProcessor] Detecting edges on image: {image_path} using method {method}")
            # 1. Load Image (Core handles grayscale conversion)
            img = cv2.imread(image_path)
            if img is None:
                raise ValueError(f"Failed to load image for edge detection: {image_path}")

            # Backup
            if not await self._backup_image(image_path):
                logger.warning(f"Could not create backup for {image_path}, proceeding without backup.")

            # 2. Apply Edge Detection using core method
            processed_img_core = self._core_detect_edges(img, method, threshold1, threshold2)
            logger.info(f"[ImageProcessor] Edge detection ({method}) applied by core.")

            # 3. Ensure output is BGR for saving (core might return grayscale)
            if len(processed_img_core.shape) == 2:
                processed_img_save = cv2.cvtColor(processed_img_core, cv2.COLOR_GRAY2BGR)
            else:
                processed_img_save = processed_img_core

            # 4. Overwrite Original Image
            params = []
            if image_path.lower().endswith(('.tif', '.tiff')):
                params = [cv2.IMWRITE_TIFF_COMPRESSION, 1]
            success = cv2.imwrite(image_path, processed_img_save, params)
            if not success:
                raise ValueError("Failed to save edge detected image.")
            logger.info(f"[ImageProcessor] Edge detected image saved to {image_path}.")

            return True

        except ValueError as ve:
            logger.error(f"[ImageProcessor] Edge detection validation error for {image_path}: {ve}")
            return False
        except Exception as e:
            logger.error(f"[ImageProcessor] Error during edge detection for {image_path}: {e}", exc_info=True)
            return False

    async def threshold_image(
        self,
        image_path: str,
        threshold_value: int = 128,
        max_value: int = 255,
        threshold_type: str = 'binary' # ('binary', 'binary_inv', 'otsu')
    ) -> bool:
        """
        Applies thresholding to an image in place.
        This acts as a wrapper around the existing image_processing function.
        
        Args:
            image_path: Path to the image file.
            threshold_value: Threshold value.
            max_value: Max value for pixels above threshold.
            threshold_type: Type of thresholding.
            
        Returns:
            True if successful, False otherwise.
        """
        # Removed import: Now uses internal core method
        # from app.services.image_processing import apply_threshold as process_apply_threshold
        try:
            logger.info(f"[ImageProcessor] Thresholding image: {image_path} with type {threshold_type}, value {threshold_value}")

            # Validate type
            if threshold_type not in ['binary', 'binary_inv', 'otsu']:
                raise ValueError(f"Invalid threshold type: {threshold_type}")

            # Map string type to OpenCV constant
            cv_threshold_type = cv2.THRESH_BINARY
            if threshold_type == 'binary_inv':
                cv_threshold_type = cv2.THRESH_BINARY_INV
            elif threshold_type == 'otsu':
                # For OTSU, threshold_value is not used directly, but needed by cv2.threshold
                cv_threshold_type = cv2.THRESH_BINARY + cv2.THRESH_OTSU

            # Backup the image
            if not await self._backup_image(image_path):
                logger.warning(f"Could not create backup for {image_path}, proceeding without backup.")

            # Read the image
            img = cv2.imread(image_path)
            if img is None:
                logger.error(f"Threshold Image Error: Failed to read image: {image_path}")
                return False

            # Apply the core logic using internal method
            thresholded_img = self._core_apply_threshold(
                img,
                threshold_value,
                max_value,
                cv_threshold_type
            )

            # Overwrite the original image
            params = []
            if image_path.lower().endswith(('.tif', '.tiff')):
                params = [cv2.IMWRITE_TIFF_COMPRESSION, 1] # No compression
            success = cv2.imwrite(image_path, thresholded_img, params)

            if not success:
                # Attempt to restore from backup if write failed
                # await self.restore_image(image_path) # Consider adding restore logic
                raise ValueError("Failed to save thresholded image.")

            logger.info(f"[ImageProcessor] Thresholding applied successfully to {image_path}.")
            return True

        except ValueError as ve:
            logger.error(f"[ImageProcessor] Threshold validation error for {image_path}: {ve}")
            return False
        except Exception as e:
            logger.error(f"[ImageProcessor] Error during thresholding for {image_path}: {e}", exc_info=True)
            return False
