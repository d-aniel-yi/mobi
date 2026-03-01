import cv2
import numpy as np
import os
import pytesseract
import re
import tifffile
from typing import Dict, Any, Optional, Tuple
from sqlalchemy.orm import Session
import logging

from app.core.config import get_settings
from app.db import models
from app.schemas import image as image_schema
from app.crud import crud_image

# Setup logger
logger = logging.getLogger(__name__)

class ScaleDetectionService:
    """Service to detect scale bars in images and set image scale automatically"""
    name = "scale_detection"
    description = "Automatically detect scale bars in images and set scale information"
    
    # Scale bar detection parameters
    MIN_SCALE_BAR_WIDTH = 50  # Minimum width of scale bar in pixels
    MAX_SCALE_BAR_WIDTH = 500  # Maximum width of scale bar in pixels
    MIN_SCALE_BAR_HEIGHT = 2   # Minimum height of scale bar in pixels
    MAX_SCALE_BAR_HEIGHT = 20  # Maximum height of scale bar in pixels
    
    # Scale text detection parameters
    TEXT_SEARCH_MARGIN = 50    # Pixels to search around scale bar for text
    
    def __init__(self):
        pass
    
    async def process(self, db: Session) -> Dict[str, Any]:
        """Process all images that don't have scale set - kept for API compatibility"""
        logger.info("Starting automatic scale detection")
        
        # Get all images without scale information
        images = db.query(models.Image).filter(
            models.Image.is_deleted == False,
            models.Image.scale_pixels == None
        ).all()
        
        if not images:
            logger.info("No images without scale information found")
            return {"processed": 0, "successful": 0}
        
        processed = 0
        successful = 0
        
        # Process each image
        for image in images:
            try:
                # Get image path
                image_path = os.path.join(get_settings().UPLOAD_DIR, image.filename)
                
                # Process image
                scale_data = await self._process_image(image_path)
                
                if scale_data:
                    # Create scale update data
                    scale_update = image_schema.ImageScaleUpdate(
                        scale_pixels=scale_data["pixels"],
                        scale_real_world_value=scale_data["value"],
                        scale_unit=scale_data["unit"]
                    )
                    
                    # Update image scale
                    updated_image = crud_image.update_image_scale(
                        db=db,
                        image_id=str(image.id),
                        scale_data=scale_update,
                        user_id=str(image.user_id)
                    )
                    
                    if updated_image:
                        successful += 1
                        logger.info(f"Successfully set scale for image {image.id}: "
                                    f"{scale_data['pixels']} px = {scale_data['value']} {scale_data['unit']}")
                    else:
                        logger.warning(f"Failed to update scale for image {image.id}")
                
                processed += 1
                
            except Exception as e:
                logger.error(f"Error processing image {image.id}: {e}")
        
        logger.info(f"Completed automatic scale detection: "
                    f"processed {processed} images, successfully set scale for {successful} images")
        
        return {
            "processed": processed,
            "successful": successful
        }
    
    async def _process_image(self, image_path: str) -> Optional[Dict[str, Any]]:
        """
        Process a single image to detect scale information
        
        First tries to extract metadata from TIFF files, then falls back to OCR-based detection
        
        Returns:
            Dict with 'pixels', 'value', and 'unit' if successful, None otherwise
        """
        try:
            # First check if this is a TIFF file with metadata
            if image_path.lower().endswith(('.tif', '.tiff')):
                logger.info(f"Checking TIFF metadata for {image_path}")
                metadata_scale = await self._extract_tiff_metadata(image_path)
                if metadata_scale:
                    logger.info(f"Successfully extracted scale from TIFF metadata for {image_path}")
                    return metadata_scale
                logger.info(f"No scale information found in TIFF metadata for {image_path}, falling back to OCR")
            
            # If not a TIFF or no metadata found, proceed with OCR-based detection
            # Read image
            img = cv2.imread(image_path)
            if img is None:
                logger.warning(f"Failed to read image: {image_path}")
                return None
            
            # Detect scale bar
            scale_bar = await self._detect_scale_bar(img)
            if not scale_bar:
                return None
            
            # Get scale bar measurements
            scale_pixels = scale_bar["width"]
            
            # Extract text near scale bar
            scale_text = await self._extract_scale_text(
                img, 
                scale_bar["x"], 
                scale_bar["y"], 
                scale_bar["width"], 
                scale_bar["height"]
            )
            
            if not scale_text:
                logger.info(f"No scale text found in image {image_path}")
                return None
            
            # Parse scale text to get value and unit
            scale_value, scale_unit = await self._parse_scale_text(scale_text)
            
            if not scale_value or not scale_unit:
                logger.info(f"Could not parse scale text '{scale_text}' in image {image_path}")
                return None
            
            return {
                "pixels": float(scale_pixels),
                "value": float(scale_value),
                "unit": scale_unit
            }
            
        except Exception as e:
            logger.error(f"Error processing image {image_path}: {e}")
            return None
    
    async def _extract_tiff_metadata(self, tiff_path: str) -> Optional[Dict[str, Any]]:
        """
        Extract scale information from TIFF metadata
        
        Returns:
            Dict with 'pixels', 'value', and 'unit' if successful, None otherwise
        """
        try:
            with tifffile.TiffFile(tiff_path) as tif:
                page = tif.pages[0]
                
                # Try to handle different formats of metadata
                
                # Method 1: FEI microscopes typically use tag 34682
                if 34682 in page.tags:
                    custom_tag_dict = page.tags[34682].value
                    
                    # Check different paths in the metadata dictionary
                    # FEI typically has PixelWidth/PixelHeight under "Scan" or "EScan"
                    for scan_key in ["Scan", "EScan", "Image"]:
                        scan_dict = custom_tag_dict.get(scan_key, {})
                        
                        # Get pixel dimensions
                        pixel_width = scan_dict.get("PixelWidth")
                        pixel_height = scan_dict.get("PixelHeight")
                        
                        if pixel_width and pixel_height:
                            # Typically these are in meters, convert to appropriate unit
                            width_m = float(pixel_width)
                            
                            # Determine appropriate unit and conversion
                            if width_m < 1e-9:  # Less than 1 nm
                                value = width_m * 1e12
                                unit = "pm"  # picometers
                            elif width_m < 1e-6:  # Less than 1 µm
                                value = width_m * 1e9
                                unit = "nm"  # nanometers
                            elif width_m < 1e-3:  # Less than 1 mm
                                value = width_m * 1e6
                                unit = "µm"  # micrometers
                            elif width_m < 1:  # Less than 1 m
                                value = width_m * 1e3
                                unit = "mm"  # millimeters
                            else:
                                value = width_m
                                unit = "m"  # meters
                            
                            return {
                                "pixels": 1.0,  # 1 pixel = value in unit
                                "value": value,
                                "unit": unit
                            }
                
                # Method 2: Check for resolution tags (common in many TIFF files)
                # TIFF resolution is typically stored as rational numbers (num/denom)
                # for X and Y resolution, plus a unit tag
                if 282 in page.tags and 283 in page.tags:  # XResolution and YResolution tags
                    x_res = page.tags[282].value
                    y_res = page.tags[283].value
                    
                    # Check if there's a resolution unit tag
                    if 296 in page.tags:  # ResolutionUnit tag
                        res_unit = page.tags[296].value
                        unit = "inch" if res_unit == 2 else "cm" if res_unit == 3 else "unknown"
                        
                        # X resolution as pixels per unit
                        x_res_val = float(x_res[0]) / float(x_res[1])
                        
                        # Convert to unit per pixel (inverse of pixels per unit)
                        value = 1.0 / x_res_val if x_res_val > 0 else 0
                        
                        if value > 0:
                            return {
                                "pixels": 1.0,
                                "value": value,
                                "unit": unit
                            }
                
                # No recognized metadata format found
                return None
        except Exception as e:
            logger.error(f"Error extracting TIFF metadata from {tiff_path}: {e}")
            return None
    
    async def _detect_scale_bar(self, img: np.ndarray) -> Optional[Dict[str, Any]]:
        """
        Detect a scale bar in the image
        
        Returns:
            Dict with 'x', 'y', 'width', 'height' if a scale bar is found, None otherwise
        """
        try:
            # Convert to grayscale
            gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
            
            # Threshold to binary
            _, binary = cv2.threshold(gray, 200, 255, cv2.THRESH_BINARY)
            
            # Find contours
            contours, _ = cv2.findContours(binary, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
            
            # Filter contours by size and shape to find scale bar-like objects
            scale_bar_candidates = []
            
            for contour in contours:
                x, y, w, h = cv2.boundingRect(contour)
                
                # Check if dimensions match our criteria for a scale bar
                if (self.MIN_SCALE_BAR_WIDTH <= w <= self.MAX_SCALE_BAR_WIDTH and
                    self.MIN_SCALE_BAR_HEIGHT <= h <= self.MAX_SCALE_BAR_HEIGHT):
                    
                    # Calculate aspect ratio
                    aspect_ratio = w / h
                    
                    # Scale bars typically have a high aspect ratio
                    if aspect_ratio > 5:
                        scale_bar_candidates.append({
                            "x": x,
                            "y": y,
                            "width": w,
                            "height": h,
                            "aspect_ratio": aspect_ratio
                        })
            
            # Sort candidates by aspect ratio (highest first)
            scale_bar_candidates.sort(key=lambda x: x["aspect_ratio"], reverse=True)
            
            # Return the most likely scale bar (highest aspect ratio)
            if scale_bar_candidates:
                return scale_bar_candidates[0]
            
            return None
            
        except Exception as e:
            logger.error(f"Error detecting scale bar: {e}")
            return None
    
    async def _extract_scale_text(
        self, img: np.ndarray, x: int, y: int, width: int, height: int
    ) -> Optional[str]:
        """
        Extract text near a scale bar
        
        Args:
            img: Image array
            x, y: Top-left coordinates of scale bar
            width, height: Dimensions of scale bar
        
        Returns:
            Extracted text if found, None otherwise
        """
        try:
            # Define region to search for text (around the scale bar)
            y_min = max(0, y - self.TEXT_SEARCH_MARGIN)
            y_max = min(img.shape[0], y + height + self.TEXT_SEARCH_MARGIN)
            x_min = max(0, x - self.TEXT_SEARCH_MARGIN)
            x_max = min(img.shape[1], x + width + self.TEXT_SEARCH_MARGIN)
            
            # Extract region
            text_region = img[y_min:y_max, x_min:x_max]
            
            # Use Tesseract to extract text
            text = pytesseract.image_to_string(text_region)
            
            if text.strip():
                return text.strip()
            
            return None
            
        except Exception as e:
            logger.error(f"Error extracting scale text: {e}")
            return None
    
    async def _parse_scale_text(self, text: str) -> Tuple[Optional[float], Optional[str]]:
        """
        Parse scale text to extract value and unit
        
        Args:
            text: Text to parse
        
        Returns:
            Tuple of (value, unit) if parsed successfully, (None, None) otherwise
        """
        try:
            # Common patterns for scale text
            # Examples: "10 μm", "100 nm", "500 um", "1 mm", "2.5 cm"
            patterns = [
                r'(\d+(?:\.\d+)?)\s*([µuμ]?m|mm|cm|nm|km)', # Number followed by unit
                r'(\d+(?:\.\d+)?)\s*microns?',  # Special case for "microns"
                r'scale\D*(\d+(?:\.\d+)?)\s*([µuμ]?m|mm|cm|nm|km)',  # "scale" followed by number and unit
                r'bar\D*(\d+(?:\.\d+)?)\s*([µuμ]?m|mm|cm|nm|km)'  # "bar" followed by number and unit
            ]
            
            for pattern in patterns:
                match = re.search(pattern, text, re.IGNORECASE)
                if match:
                    value = match.group(1)
                    unit = match.group(2).lower()
                    
                    # Normalize unit
                    if unit in ['μm', 'um', 'µm']:
                        unit = 'µm'  # Use micro symbol
                    
                    return value, unit
            
            return None, None
            
        except Exception as e:
            logger.error(f"Error parsing scale text: {e}")
            return None, None 