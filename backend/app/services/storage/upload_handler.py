"""
Handles the orchestration of the image upload process.
"""

import logging
import cv2
import numpy as np
from typing import Dict, Any, Optional
from pathlib import Path
import uuid

from fastapi import UploadFile
from sqlalchemy.orm import Session

from .file_manager import FileManager
from .thumbnail import ThumbnailGenerator
from app.crud import crud_image
from app.schemas import image as image_schema
from app.core.config import get_settings

logger = logging.getLogger(__name__)

class UploadHandler:
    """Orchestrates file upload, saving, thumbnailing, and DB creation."""

    def __init__(self, db: Session):
        self.db = db
        self.file_manager = FileManager(db=db)
        self.thumbnail_generator = ThumbnailGenerator()
        self.settings = get_settings()

    async def handle_upload(
        self, file: UploadFile, user_id: str, relative_path: Optional[str]
    ) -> Dict[str, Any]:
        """
        Handles the complete upload process for a single file.

        1. Saves original and modifiable files using FileManager.
        2. Attempts to generate a thumbnail using ThumbnailGenerator.
        3. Validates the image using OpenCV.
        4. Creates the Image record in the database.
        5. Returns the metadata of the created image record.
        """
        logger.info(f"[UploadHandler] Starting upload for file: {file.filename}")
        logger.info(f"[UploadHandler]   User ID: {user_id}")
        logger.info(f"[UploadHandler]   Relative path input: '{relative_path}'")
        logger.info(f"[UploadHandler]   Relative path type: {type(relative_path)}")
        
        saved_file_info: Optional[Dict[str, Any]] = None
        thumbnail_save_path: Optional[Path] = None

        try:
            # 1. Save files using FileManager
            saved_file_info = await self.file_manager.save_uploaded_file(
                file=file,
                user_id=user_id,
                relative_path=relative_path
            )
            modifiable_path = saved_file_info["modifiable_path"]
            original_path = saved_file_info["original_path"]
            thumbnail_save_path = saved_file_info["thumbnail_path_suggestion"]

            # 2. Generate Thumbnail (using the modifiable path as source)
            logger.info(f"[UploadHandler] Attempting thumbnail generation for {modifiable_path}")
            thumbnail_generated = await self.thumbnail_generator.generate_thumbnail(
                source_image_path=modifiable_path,
                thumbnail_save_path=thumbnail_save_path
            )
            if not thumbnail_generated:
                logger.warning(f"[UploadHandler] Thumbnail generation failed for {modifiable_path}. Setting thumbnail_path to None for DB.")
                # Keep thumbnail_save_path as the *intended* path for DB, but know it failed
                # Or set it to None here if DB should store None when generation fails. Let's store the intended path for now.
                pass # Keep thumbnail_save_path as the suggestion
            else:
                logger.info(f"[UploadHandler] Thumbnail generation succeeded: {thumbnail_save_path}")

            # 3. Validate Image using OpenCV (read from modifiable path)
            logger.info(f"[UploadHandler] Validating image file: {modifiable_path}")
            # Read the file content directly for validation to avoid re-reading
            # We already have the content from file_manager.save_uploaded_file if we return it
            # Or re-read for simplicity now:
            img_bytes = modifiable_path.read_bytes()
            nparr = np.frombuffer(img_bytes, np.uint8)
            img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)

            if img is None:
                logger.error(f"[UploadHandler] OpenCV validation failed for {modifiable_path}. Invalid image format.")
                raise ValueError("Invalid image file format or corrupted image.")

            height, width = img.shape[:2]
            logger.info(f"[UploadHandler] Image validated successfully. Dimensions: {width}x{height}")

            # 4. Create Image DB Record
            image_data = image_schema.ImageCreate(
                id=uuid.UUID(saved_file_info["image_uuid"]), # Use the generated UUID
                filename=modifiable_path.name, # Store modifiable filename
                original_filename=saved_file_info["original_filename"],
                path=str(modifiable_path), # Store absolute path
                original_path=str(original_path),
                thumbnail_path=str(thumbnail_save_path) if thumbnail_generated else None, # Store path only if generated
                relative_path=relative_path,
                width=width,
                height=height,
                original_width=width, # Initial original dims are same as current
                original_height=height,
                file_size=saved_file_info["file_size"],
                mime_type=saved_file_info["mime_type"],
                user_id=uuid.UUID(user_id),
                current_rotation_angle=0.0 # Initialize rotation
            )

            logger.debug(f"[UPLOAD_HANDLER DEBUG] Creating ImageCreate schema with:")
            logger.debug(f"[UPLOAD_HANDLER DEBUG]   relative_path: '{image_data.relative_path}'")
            logger.debug(f"[UPLOAD_HANDLER DEBUG]   relative_path type: {type(image_data.relative_path)}")
            logger.debug(f"[UPLOAD_HANDLER DEBUG]   original_filename: '{image_data.original_filename}'")

            logger.info(f"[UploadHandler] Creating database record for image {saved_file_info['image_uuid']}")
            db_image = crud_image.create_image(db=self.db, image=image_data, user_id=user_id)
            
            logger.debug(f"[UPLOAD_HANDLER DEBUG] Database record created:")
            logger.debug(f"[UPLOAD_HANDLER DEBUG]   DB relative_path: '{db_image.relative_path}'")
            logger.debug(f"[UPLOAD_HANDLER DEBUG]   DB relative_path type: {type(db_image.relative_path)}")
            logger.debug(f"[UPLOAD_HANDLER DEBUG]   DB ID: {db_image.id}")
            
            logger.info(f"[UploadHandler] Database record created. DB Image ID: {db_image.id}")

            # 5. Construct and Return Response (similar to image_service.get_image format)
            image_url = f"/uploads/{db_image.filename}"
            thumbnail_url = None
            if db_image.thumbnail_path:
                thumbnail_filename = Path(db_image.thumbnail_path).name
                thumbnail_url = f"/uploads/{thumbnail_filename}"

            return {
                "id": str(db_image.id),
                "filename": db_image.original_filename,
                "relative_path": db_image.relative_path,
                "thumbnail_path": thumbnail_url,
                "width": db_image.width,
                "height": db_image.height,
                "path": image_url, # URL to modifiable image
                "url": image_url,
                "file_size": db_image.file_size,
                "mime_type": db_image.mime_type,
                "created_at": db_image.created_at.isoformat(),
                # Add other relevant fields consistent with get_image if needed
                "scale_pixels": db_image.scale_pixels,
                "scale_real_world_value": db_image.scale_real_world_value,
                "scale_unit": db_image.scale_unit,
                "is_owned": True # Uploaded image is always owned
            }

        except Exception as e:
            logger.error(f"[UploadHandler] Upload failed: {e}", exc_info=True)
            # Cleanup potentially created files if save_uploaded_file didn't already
            if saved_file_info:
                self.file_manager.delete_image_files(
                    modifiable_path=saved_file_info["modifiable_path"],
                    original_path=saved_file_info["original_path"],
                    thumbnail_path=saved_file_info["thumbnail_path_suggestion"] # Attempt delete even if generation failed
                )
            # Re-raise a generic error or a more specific one depending on desired API response
            raise ValueError(f"Image upload failed: {e}") from e