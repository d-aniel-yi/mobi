import os
import logging
from typing import Dict, Any, Optional, List
from sqlalchemy.orm import Session
import tifffile

from app.db import models
from app.crud import crud_image, crud_image_metadata
from app.schemas.image_metadata import ImageMetadataCreate
from app.core.config import get_settings

logger = logging.getLogger(__name__)

class MetadataService:
    """Service to extract and store metadata from image files."""

    def __init__(self, db: Session):
        self.db = db

    async def extract_and_store_metadata(self, image_id: str, user_id: str) -> bool:
        """
        Orchestrates the metadata extraction process for a given image.
        
        Args:
            image_id: The ID of the image to process.
            user_id: The ID of the user requesting the operation.

        Returns:
            True if metadata was successfully extracted and stored, False otherwise.
        """
        logger.info(f"[MetadataService] Starting metadata extraction for image_id: {image_id}")
        try:
            # 1. Get image from DB
            db_image = crud_image.get_accessible_image_by_id(self.db, image_id=image_id, user_id=user_id)
            if not db_image:
                logger.warning(f"Metadata extraction failed: Image {image_id} not found or access denied for user {user_id}.")
                return False

            image_path = os.path.join(get_settings().UPLOAD_DIR, db_image.filename)

            # 2. Dispatch to the correct parser based on file type
            metadata = None
            file_ext = os.path.splitext(image_path)[1].lower()

            if file_ext in ['.tif', '.tiff']:
                logger.info(f"[MetadataService] Using TIFF parser for: {image_path}")
                metadata = await self._parse_tiff_metadata(image_path)
            # Add other parsers here in the future (e.g., for .jpg, .png with EXIF)
            # elif file_ext in ['.jpg', '.jpeg']:
            #     metadata = await self._parse_jpeg_metadata(image_path)
            else:
                logger.info(f"[MetadataService] No specific metadata parser for file type '{file_ext}' of image {image_id}.")
                return True # Not an error, just nothing to do.

            if not metadata:
                logger.info(f"[MetadataService] No metadata was extracted from image {image_id}.")
                return True

            # 3. Store the metadata in the database
            metadata_to_create = [
                ImageMetadataCreate(image_id=image_id, key=key, value=value)
                for key, value in metadata.items()
            ]
            
            logger.info(f"[MetadataService] Preparing to bulk create {len(metadata_to_create)} metadata entries.")
            # The schema will validate this structure
            crud_image_metadata.bulk_create_image_metadata(
                db=self.db,
                metadata_list=metadata_to_create,
                user_id=user_id
            )
            
            logger.info(f"[MetadataService] Successfully stored {len(metadata)} metadata entries for image {image_id}.")
            return True

        except Exception as e:
            logger.error(f"[MetadataService] Error during metadata extraction for image {image_id}: {e}", exc_info=True)
            return False
        finally:
            logger.info(f"[MetadataService] Finished metadata extraction attempt for image_id: {image_id}")

    def _flatten_dict(self, d: Dict[str, Any], parent_key: str = '', sep: str = '_') -> Dict[str, Any]:
        """
        Flattens a nested dictionary.
        """
        items = []
        for k, v in d.items():
            new_key = parent_key + sep + k if parent_key else k
            if isinstance(v, dict):
                items.extend(self._flatten_dict(v, new_key, sep=sep).items())
            else:
                # Attempt to make value JSON serializable
                if isinstance(v, (bytes, bytearray)):
                    v = v.decode('utf-8', errors='ignore')
                elif not isinstance(v, (str, int, float, bool, type(None))):
                    v = str(v) # Convert non-standard types to string
                items.append((new_key, v))
        return dict(items)


    async def _parse_tiff_metadata(self, tiff_path: str) -> Optional[Dict[str, Any]]:
        """
        Extracts metadata from TIFF files, focusing on FEI/ThermoFisher SEM formats.
        """
        logger.info(f"[MetadataService] Parsing TIFF metadata for: {tiff_path}")
        try:
            with tifffile.TiffFile(tiff_path) as tif:
                if not tif.pages:
                    logger.warning(f"[MetadataService] TIFF file has no pages: {tiff_path}")
                    return None
                
                page = tif.pages[0]
                extracted_metadata = {}

                # Method 1: FEI/ThermoFisher custom tag
                if 34682 in page.tags:
                    logger.info("[MetadataService] Found FEI/ThermoFisher custom tag (34682).")
                    fei_metadata = page.tags[34682].value
                    if isinstance(fei_metadata, dict):
                        logger.info(f"[MetadataService] Flattening {len(fei_metadata)} root keys from FEI metadata dict.")
                        flattened_metadata = self._flatten_dict(fei_metadata)
                        extracted_metadata.update(flattened_metadata)
                        logger.info(f"[MetadataService] Added {len(flattened_metadata)} flattened keys to result.")

                # Method 2: Standard TIFF resolution tags
                x_res_tag = page.tags.get(282) # XResolution
                y_res_tag = page.tags.get(283) # YResolution
                res_unit_tag = page.tags.get(296) # ResolutionUnit

                if x_res_tag and y_res_tag and res_unit_tag:
                    logger.info("[MetadataService] Found standard TIFF resolution tags.")
                    x_res = x_res_tag.value
                    y_res = y_res_tag.value
                    res_unit = res_unit_tag.value

                    if isinstance(x_res, (tuple, list)) and len(x_res) == 2:
                        extracted_metadata['XResolution'] = f"{x_res[0]}/{x_res[1]}"
                    
                    if isinstance(y_res, (tuple, list)) and len(y_res) == 2:
                        extracted_metadata['YResolution'] = f"{y_res[0]}/{y_res[1]}"
                    
                    unit_map = {1: 'NoUnit', 2: 'Inch', 3: 'Centimeter'}
                    extracted_metadata['ResolutionUnit'] = unit_map.get(res_unit, 'Unknown')
                
                # Add other standard tags if needed
                software_tag = page.tags.get('Software')
                if software_tag:
                    extracted_metadata['Software'] = software_tag.value

                logger.info(f"[MetadataService] Extracted a total of {len(extracted_metadata)} key-value pairs from TIFF.")
                return extracted_metadata if extracted_metadata else None

        except Exception as e:
            logger.error(f"[MetadataService] Error extracting TIFF metadata from {tiff_path}: {e}", exc_info=True)
            return None 