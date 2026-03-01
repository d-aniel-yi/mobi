"""
File system operations for managing image files.
This module is part of the service decomposition effort.
"""

import os
import logging
from pathlib import Path
from uuid import uuid4
from typing import Tuple, Optional, Dict, Any

from fastapi import UploadFile
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db import models
from app.crud import crud_image

# Configure logging
logger = logging.getLogger(__name__)

class FileManager:
    """Manages file system operations for images and other assets."""
    
    def __init__(self, db: Session):
        self.db = db
        self.settings = get_settings()
        self.upload_dir = Path(self.settings.UPLOAD_DIR)
        # Ensure upload directory exists
        self.upload_dir.mkdir(parents=True, exist_ok=True)
        logger.info(f"FileManager initialized. Upload directory: {self.upload_dir}")
        
    async def save_uploaded_file(
        self, file: UploadFile, user_id: str, relative_path: Optional[str]
    ) -> Dict[str, Any]:
        """
        Saves an uploaded file, creating both an original and a modifiable copy.
        Generates necessary paths and returns metadata.

        Returns:
            A dictionary containing paths and metadata:
            {
                "image_uuid": str,
                "original_filename": str,
                "file_extension": str,
                "mime_type": str,
                "file_size": int,
                "modifiable_path": Path,
                "original_path": Path,
                "thumbnail_path_suggestion": Path # Suggested path for the thumbnail
            }
        """
        image_uuid = str(uuid4())
        original_filename = file.filename
        file_extension = Path(original_filename).suffix.lower() or '.jpg' # Default to .jpg if no extension
        mime_type = file.content_type or "image/jpeg" # Default mime type

        # Define filenames
        modifiable_filename = f"{image_uuid}{file_extension}"
        original_internal_filename = f"{image_uuid}_orig{file_extension}"
        thumbnail_filename = f"{image_uuid}_thumb.jpg" # Thumbnails are always JPEG

        # Define full paths
        modifiable_path = self.upload_dir / modifiable_filename
        original_path = self.upload_dir / original_internal_filename
        thumbnail_path_suggestion = self.upload_dir / thumbnail_filename

        logger.info(f"[FileManager] Processing upload: {original_filename} (UUID: {image_uuid})")
        logger.info(f"[FileManager]   Modifiable path: {modifiable_path}")
        logger.info(f"[FileManager]   Original path: {original_path}")
        logger.info(f"[FileManager]   Thumbnail path suggestion: {thumbnail_path_suggestion}")

        contents = await file.read()
        file_size = len(contents)

        # Save both files
        try:
            # Save modifiable copy
            with open(modifiable_path, "wb") as f:
                f.write(contents)
            logger.info(f"[FileManager] Saved modifiable file: {modifiable_path}")

            # Save original copy
            with open(original_path, "wb") as f:
                f.write(contents)
            logger.info(f"[FileManager] Saved original file: {original_path}")

            return {
                "image_uuid": image_uuid,
                "original_filename": original_filename,
                "file_extension": file_extension,
                "mime_type": mime_type,
                "file_size": file_size,
                "modifiable_path": modifiable_path,
                "original_path": original_path,
                "thumbnail_path_suggestion": thumbnail_path_suggestion
            }

        except Exception as e:
            logger.error(f"[FileManager] Failed to save files for UUID {image_uuid}: {e}", exc_info=True)
            # Attempt cleanup if saving failed partially
            if modifiable_path.exists():
                try: modifiable_path.unlink()
                except OSError: logger.error(f"Failed to clean up {modifiable_path}")
            if original_path.exists():
                try: original_path.unlink()
                except OSError: logger.error(f"Failed to clean up {original_path}")
            raise # Re-raise the exception after attempting cleanup

    def get_processed_path(self, original_path: Path) -> Path:
        """Generate a path for a processed version of an image."""
        # Simple example: append '_processed' before the extension
        # This might need refinement based on actual processing steps
        processed_filename = f"{original_path.stem}_processed{original_path.suffix}"
        return original_path.parent / processed_filename

    def delete_file(self, file_path: Path) -> bool:
        """Deletes a single file if it exists."""
        try:
            if file_path.exists() and file_path.is_file():
                file_path.unlink()
                logger.info(f"[FileManager] Deleted file: {file_path}")
                return True
            elif not file_path.exists():
                logger.warning(f"[FileManager] Attempted to delete non-existent file: {file_path}")
                return False # File didn't exist, not an error but not deleted either
            else:
                 logger.warning(f"[FileManager] Attempted to delete non-file path: {file_path}")
                 return False
        except OSError as e:
            logger.error(f"[FileManager] Error deleting file {file_path}: {e}")
            return False

    def delete_image_files(self, modifiable_path: Path, original_path: Optional[Path] = None, thumbnail_path: Optional[Path] = None) -> Dict[str, bool]:
        """
        Deletes the modifiable image file and optionally the original and thumbnail files.

        Returns:
            A dictionary indicating the success status for each file type.
        """
        results = {
            "modifiable": self.delete_file(modifiable_path),
            "original": False,
            "thumbnail": False
        }
        if original_path:
            results["original"] = self.delete_file(original_path)
        if thumbnail_path:
            results["thumbnail"] = self.delete_file(thumbnail_path)

        return results

    async def get_file_path(self, image_id: str, user_id: str) -> Optional[str]:
        """Get the filesystem path for an image."""
        try:
            image = crud_image.get_image(self.db, image_id)
            if not image or str(image.user_id) != user_id:
                return None
            return os.path.join(self.settings.UPLOAD_DIR, image.filename)
        except Exception as e:
            logger.error(f"Failed to get file path for image {image_id}: {e}")
            return None
            
    async def purge_deleted_files(self) -> int:
        """Remove all files that are marked as deleted in the database."""
        try:
            deleted_images = crud_image.get_deleted_images(self.db)
            count = 0
            for image in deleted_images:
                file_path = os.path.join(self.settings.UPLOAD_DIR, image.filename)
                if await self.delete_file(Path(file_path)):
                    count += 1
            return count
        except Exception as e:
            logger.error(f"Failed to purge deleted files: {e}")
            return 0 