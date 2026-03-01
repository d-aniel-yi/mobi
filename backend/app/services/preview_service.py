import os
import base64
import io
import cv2
import numpy as np
import logging
from typing import Dict, Any, Optional
from PIL import Image

from app.services.transform.image_processor import ImageProcessor

logger = logging.getLogger(__name__)

async def generate_preview(
    image_path: str, 
    processor_type: str, 
    params: Dict[str, Any],
    preview_width: int = 200,
    preview_height: int = 150
) -> str:
    """
    Generate a preview image by applying processing effects to a resized copy
    of the image without modifying the original.
    
    Args:
        image_path: Path to the original image
        processor_type: Type of processing to apply (threshold, filter, edges, detect)
        params: Parameters specific to the processor type
        preview_width: Width of the preview image
        preview_height: Height of the preview image
        
    Returns:
        Base64 encoded string representation of the processed image
    """
    try:
        # Load the image
        if image_path.lower().endswith(('.tif', '.tiff')):
            # Handle TIFF images
            img = cv2.imread(image_path, cv2.IMREAD_UNCHANGED)
            if img is None:
                raise ValueError(f"Failed to load TIFF image: {image_path}")
        else:
            # Regular images
            img = cv2.imread(image_path)
            if img is None:
                raise ValueError(f"Failed to load image: {image_path}")
        
        # Instantiate processor once
        processor = ImageProcessor()

        # Resize image for preview using ImageProcessor's core method
        img_small = processor._core_resize_image(img, preview_width, preview_height)
        
        # Apply processing based on processor_type
        processed_img = None
        # processor = None # No longer needed here, instantiated above

        if processor_type == "threshold":
            # Extract parameters
            threshold_value = params.get("threshold_value", 127)
            max_value = params.get("max_value", 255)
            # Map string type to OpenCV constant (must match ImageProcessor logic)
            threshold_type_str = params.get("threshold_type_str", "binary") # Use a diff key
            cv_threshold_type = cv2.THRESH_BINARY
            if threshold_type_str == 'binary_inv':
                cv_threshold_type = cv2.THRESH_BINARY_INV
            elif threshold_type_str == 'otsu':
                cv_threshold_type = cv2.THRESH_BINARY + cv2.THRESH_OTSU

            # Apply core algorithm via ImageProcessor instance
            processed_img = processor._core_apply_threshold(
                img_small, threshold_value, max_value, cv_threshold_type
            )

        elif processor_type == "filter":
            # Extract parameters
            filter_type = params.get("filter_type")
            kernel_size = params.get("kernel_size", 3)
            
            # Apply core algorithm via ImageProcessor instance
            processed_img = processor._core_apply_filter(img_small, filter_type, kernel_size)
                
        elif processor_type == "edges":
            # Extract parameters
            method = params.get("method")
            threshold1 = params.get("threshold1", 100)
            threshold2 = params.get("threshold2", 200)
            
            # Apply core algorithm via ImageProcessor instance
            processed_img = processor._core_detect_edges(img_small, method, threshold1, threshold2)
                
        elif processor_type == "adjust":
            # Instantiate ImageProcessor to use its core logic
            processor = ImageProcessor()
            # Extract parameters
            auto_adjust = params.get("autoAdjust", True)

            # Apply core algorithm via ImageProcessor instance
            if auto_adjust:
                processed_img = processor._core_auto_adjust_contrast_brightness(img_small)
            else:
                brightness = float(params.get("brightness", 0))
                contrast = float(params.get("contrast", 0))
                processed_img = processor._core_manual_adjust_contrast_brightness(img_small, brightness, contrast)

        elif processor_type == "detect":
            # For feature detection, simply use the small image as is
            processed_img = img_small
            
        else:
            raise ValueError(f"Unsupported processor type: {processor_type}")
            
        if processed_img is None:
            raise ValueError("Processing failed to produce an output image")
            
        # Create base64 representation
        # Convert OpenCV BGR to RGB for PIL if image is color (has 3 dimensions and 3 channels)
        # Check if image is color by safely inspecting its shape
        if len(processed_img.shape) == 3 and processed_img.shape[2] == 3:
            processed_img = cv2.cvtColor(processed_img, cv2.COLOR_BGR2RGB)
            
        # Convert to PIL Image
        pil_img = Image.fromarray(processed_img)
        
        # Save to buffer
        buffer = io.BytesIO()
        pil_img.save(buffer, format="JPEG", quality=85)
        buffer.seek(0)
        
        # Convert to base64
        img_base64 = base64.b64encode(buffer.getvalue()).decode("utf-8")
        
        return f"data:image/jpeg;base64,{img_base64}"
        
    except Exception as e:
        logger.error(f"Error generating preview: {str(e)}")
        raise 