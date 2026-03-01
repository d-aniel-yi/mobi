"""
Thumbnail generation for images.
This module is part of the service decomposition effort.
"""

import os
import asyncio
import logging
from pathlib import Path
from PIL import Image as PILImage
from typing import Optional, Tuple

# Configure logging
logger = logging.getLogger(__name__)

class ThumbnailGenerator:
    """Handles generation of image thumbnails."""
    
    def __init__(self, default_size: Tuple[int, int] = (300, 300)):
        self.default_size = default_size
        
    async def generate_thumbnail(
        self, 
        source_image_path: Path, 
        thumbnail_save_path: Path, 
        size: Optional[Tuple[int, int]] = None
    ) -> bool:
        """
        Generates a thumbnail (as JPEG) for an image asynchronously and saves it.
        Returns True if successful, False otherwise.
        """
        try:
            logger.info(f"Starting async thumbnail generation: {source_image_path} -> {thumbnail_save_path}")
            size = size or self.default_size
            await asyncio.to_thread(
                self._blocking_generate_thumbnail,
                source_image_path,
                thumbnail_save_path,
                size
            )
            return True
        except FileNotFoundError:
            # Logged in blocking function, just return False
            return False
        except Exception as e:
            # Error logged in the blocking function
            logger.error(f"Async thumbnail generation failed for {source_image_path}: {e}")
            return False
            
    def _blocking_generate_thumbnail(
        self,
        source_image_path: Path,
        thumbnail_save_path: Path,
        size: Tuple[int, int]
    ) -> None:
        """Internal blocking function for thumbnail generation. Saves as JPEG."""
        try:
            with PILImage.open(source_image_path) as img:
                # Preserve aspect ratio
                img.thumbnail(size)
                
                # Convert to RGB if it has an alpha channel (RGBA) or is palette-based (P)
                if img.mode in ("RGBA", "P"):
                    logger.debug(f"Image mode is {img.mode}. Converting to RGB with white background.")
                    # Create a white background image
                    background = PILImage.new("RGB", img.size, (255, 255, 255))
                    # Paste the image onto the background using the alpha channel as mask if available
                    try:
                        # Attempt to get alpha channel for pasting
                        mask = img.getchannel('A')
                        background.paste(img, (0, 0), mask)
                        img = background
                    except (ValueError, IndexError):
                        # Handle cases where alpha isn't available or mode P has no transparency
                        logger.warning(f"Could not get alpha channel for {source_image_path}, converting directly to RGB.")
                        img = img.convert('RGB')
                elif img.mode != "RGB":
                    # Convert other modes (like L for grayscale) to RGB
                    logger.debug(f"Image mode is {img.mode}. Converting to RGB.")
                    img = img.convert('RGB')
                
                # Ensure the thumbnail directory exists (though FileManager usually ensures upload dir)
                thumbnail_save_path.parent.mkdir(parents=True, exist_ok=True)
                
                # Save as JPEG
                img.save(thumbnail_save_path, "JPEG", quality=90)
                logger.info(f"Thumbnail generated successfully: {thumbnail_save_path}")

        except FileNotFoundError:
            logger.error(f"Source image not found for thumbnail generation: {source_image_path}")
            raise # Re-raise FileNotFoundError
        except Exception as e:
            logger.error(f"Failed during blocking thumbnail generation for {source_image_path}: {e}", exc_info=True)
            # Attempt to delete partially created thumbnail if it exists
            if thumbnail_save_path.exists():
                try: thumbnail_save_path.unlink()
                except OSError: logger.error(f"Failed to clean up thumbnail {thumbnail_save_path}")
            raise # Re-raise other exceptions
            
    async def regenerate_thumbnail_if_exists(
        self,
        image_path: str,
        thumbnail_path: str,
        size: Optional[Tuple[int, int]] = None
    ) -> bool:
        """
        Regenerate thumbnail if the image exists.
        Returns True if successful, False otherwise.
        """
        if not os.path.exists(image_path):
            logger.warning(f"Cannot regenerate thumbnail: Image not found at {image_path}")
            return False
            
        return await self.generate_thumbnail(Path(image_path), Path(thumbnail_path), size) 