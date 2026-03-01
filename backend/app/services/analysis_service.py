"""
Service layer for image analysis operations like scale detection.
"""

import logging
from sqlalchemy.orm import Session
from typing import List, Dict, Any, Optional
import os

from app.core.config import get_settings
from app.db import models
from app.crud import crud_image
from app.schemas import image as image_schema
# We will likely need the underlying ScaleDetectionService logic
from app.services.scale_detection_service import ScaleDetectionService

logger = logging.getLogger(__name__)

class AnalysisService:
    """Handles image analysis tasks."""
    
    def __init__(self, db: Session):
        self.db = db
        self.settings = get_settings()
        self.scale_detector = ScaleDetectionService() # Instantiate the detector
        
    # --- Scale Detection Logic will go here --- 

    async def detect_scale_for_batch(
        self, 
        images_data: List[Dict[str, Any]], 
        user_id: str
    ) -> Dict[str, Any]:
        """
        Perform scale detection on a batch of images and update the database.
        
        Args:
            images_data: List of image metadata dictionaries (must include 'id' and 'filename').
            user_id: User ID for permission checks.
            
        Returns:
            Dict with statistics about the process: {"processed": int, "successful": int}
        """
        if not images_data:
            logger.warning("[AnalysisService] detect_scale_for_batch called with empty image list.")
            return {"processed": 0, "successful": 0}
        
        processed = 0
        successful = 0
        logger.info(f"[AnalysisService] Starting batch scale detection for user {user_id} on {len(images_data)} images.")
        
        for image_data in images_data:
            try:
                image_id = image_data.get("id")
                image_filename = image_data.get("filename") # Get filename from input data
                
                if not image_id or not image_filename:
                    logger.warning(f"[AnalysisService] Skipping scale detection: Missing id or filename in image data: {image_data}")
                    continue
                    
                # Get the DB model for this image with access check (using the provided db session)
                db_image = crud_image.get_accessible_image_by_id(self.db, image_id, user_id)
                if not db_image:
                    logger.warning(f"[AnalysisService] Skipping scale detection for image {image_id}: Not found or no access for user {user_id}.")
                    continue
                    
                # Construct the full path for the image
                image_path = os.path.join(self.settings.UPLOAD_DIR, db_image.filename) # Use filename from DB record
                if not os.path.exists(image_path):
                     logger.error(f"[AnalysisService] Skipping scale detection for image {image_id}: File not found at {image_path}")
                     continue
                
                # Process this image using the instantiated ScaleDetectionService
                scale_data = await self.scale_detector._process_image(image_path)
                
                if scale_data:
                    # Create scale update data
                    scale_update = image_schema.ImageScaleUpdate(
                        scale_pixels=scale_data["pixels"],
                        scale_real_world_value=scale_data["value"],
                        scale_unit=scale_data["unit"]
                    )
                    
                    # Update image scale in the database
                    updated_image = crud_image.update_image_scale(
                        db=self.db,
                        image_id=str(db_image.id),
                        scale_data=scale_update,
                        user_id=user_id
                    )
                    
                    if updated_image:
                        successful += 1
                        logger.info(f"[AnalysisService] Successfully set scale for image {db_image.id}: "
                                     f"{scale_data['pixels']} px = {scale_data['value']} {scale_data['unit']}")
                    else:
                         logger.error(f"[AnalysisService] Failed to update DB scale for image {db_image.id} despite detection.")
                else:
                    logger.info(f"[AnalysisService] No scale detected for image {db_image.id}")
                
                processed += 1
                
            except Exception as e:
                logger.error(f"[AnalysisService] Error processing scale detection for image {image_data.get('id')}: {e}", exc_info=True)
                # Continue with the next image despite errors
        
        logger.info(f"[AnalysisService] Batch scale detection completed for user {user_id}: "
              f"processed {processed} images, successfully set scale for {successful} images")
        
        return {
            "processed": processed,
            "successful": successful
        } 