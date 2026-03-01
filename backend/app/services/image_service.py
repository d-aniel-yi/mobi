import os
import cv2
import numpy as np
from fastapi import UploadFile, Depends
from uuid import uuid4
import uuid
from typing import List, Dict, Any, Optional, Tuple
from sqlalchemy.orm import Session
from datetime import datetime, timezone
import asyncio
from sqlalchemy import select, func, case, literal_column, union_all, distinct, or_, and_
import tifffile
from PIL import Image as PILImage # Use alias to avoid conflict with models.Image
import logging # Added logging
import io # Needed for handling potential transparency
import math # Added for rotation calculation
from pathlib import Path
from PIL import ImageDraw, ImageFont

from app.core.config import get_settings, Settings
from app.db.database import get_db
from app.db import models
from app.crud import crud_image, crud_measurement
from app.schemas import image as image_schema
from app.services.storage.file_manager import FileManager
from app.services.storage.thumbnail import ThumbnailGenerator
from app.utils.measurement_utils import get_measurement_value
from app.utils.path_utils import normalize_relative_path
from app.services.task_queue.tasks import extract_metadata_task

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# --- Constants for Overlays --- Moved from image_processing
DEFAULT_FONT_SIZE = 16
DEFAULT_LINE_WIDTH = 2
POINT_RADIUS = 4

async def list_images(
    db: Session, 
    user_id: str, 
    relative_path: Optional[str] = None
) -> List[Dict[str, Any]]:
    """
    List items (images and folders) accessible to the user within a given path.
    Includes owned and shared items.
    
    Args:
        db: Database session.
        user_id: The ID of the current user.
        relative_path: Optional path to filter items by folder (e.g., "", "folder_a", "folder_a/folder_b").
                       If None, lists all accessible root items.

    Returns:
        A list of dictionaries, each representing an image or a folder directly within the specified path.
        Each dictionary includes a 'type' field ('image' or 'folder').
    """
    settings = get_settings()

    # CRITICAL: Normalize the relative_path to ensure consistent querying
    if relative_path is not None:
        original_relative_path = relative_path
        relative_path = normalize_relative_path(relative_path)
        logger.debug(f"[LIST_IMAGES DEBUG] Path normalization:")
        logger.debug(f"[LIST_IMAGES DEBUG]   Original: '{original_relative_path}'")
        logger.debug(f"[LIST_IMAGES DEBUG]   Normalized: '{relative_path}'")

    # --- Query for Images directly within the path --- 
    # (Existing logic, slightly simplified for clarity)
    
    image_base_filters = [models.Image.is_deleted == False]
    # Determine the display string for the path *before* the main log message
    path_display_str = relative_path if relative_path is not None else "<root>"
    logger.info(f"[list_images] Called with user_id: {user_id}, relative_path: '{path_display_str}'.") # Log inputs
    
    logger.debug(f"[LIST_IMAGES DEBUG] Called with:")
    logger.debug(f"[LIST_IMAGES DEBUG]   user_id: {user_id}")
    logger.debug(f"[LIST_IMAGES DEBUG]   relative_path: '{relative_path}'")
    logger.debug(f"[LIST_IMAGES DEBUG]   relative_path type: {type(relative_path)}")
    
    if relative_path is not None:
        # If a path is specified, find images EXACTLY matching that path
        image_base_filters.append(models.Image.relative_path == relative_path)
        logger.info(f"[list_images] Applying EXACT path filter: '{relative_path}'.")
        logger.debug(f"[LIST_IMAGES DEBUG] Applying exact path filter: '{relative_path}'")
    else:
        # If no path (root), fetch all accessible images
        logger.info("[list_images] Applying NO specific relative_path filter for image query (fetching all accessible).")
        logger.debug(f"[LIST_IMAGES DEBUG] No path filter - fetching all accessible images")
        # base_filters only contains is_deleted == False in this case
    
    image_columns = [
        models.Image.id,
        models.Image.user_id,
        models.Image.filename,
        models.Image.original_filename,
        models.Image.relative_path,
        models.Image.thumbnail_path,
        models.Image.width,
        models.Image.height,
        models.Image.file_size,
        models.Image.mime_type,
        models.Image.scale_pixels,
        models.Image.scale_real_world_value,
        models.Image.scale_unit,
        models.Image.created_at,
        models.Image.updated_at,
        models.Image.is_deleted
    ]
    
    # Query for owned images
    owned_images_stmt = (
        select(
            *image_columns,
            literal_column("TRUE").label("is_owned")
        )
        .select_from(models.Image)
        .where(models.Image.user_id == user_id)
        .where(and_(*image_base_filters))
    )
    # --- Add Logging --- 
    try:
        owned_count = db.scalar(select(func.count()).select_from(owned_images_stmt.alias("owned_count_subquery")))
        logger.info(f"[list_images] Found {owned_count} potential owned images.")
    except Exception as e:
        logger.error(f"[list_images] Error counting owned images: {e}")
        owned_count = -1 # Indicate error
    # --- End Logging ---

    # Query for images shared via tasks
    shared_images_stmt = (
        select(
            *image_columns,
            literal_column("FALSE").label("is_owned")
        )
        .select_from(models.Image)
        .join(models.SharedImageAccess, models.Image.id == models.SharedImageAccess.image_id)
        .where(models.SharedImageAccess.user_id == user_id)
        .where(models.Image.user_id != user_id)
        .where(and_(*image_base_filters))
        .distinct(models.Image.id)
    )
    # --- Add Logging --- 
    try:
        # Counting distinct requires a slightly different approach, count the IDs from the distinct subquery
        shared_count = db.scalar(select(func.count()).select_from(shared_images_stmt.distinct().alias("shared_count_subquery")))
        logger.info(f"[list_images] Found {shared_count} potential shared images.")
    except Exception as e:
        logger.error(f"[list_images] Error counting shared images: {e}")
        shared_count = -1 # Indicate error
    # --- End Logging ---
    
    # Combine image queries
    combined_images_stmt = union_all(owned_images_stmt, shared_images_stmt).alias("combined_images")
    final_images_stmt = select(combined_images_stmt)
    image_results = db.execute(final_images_stmt).mappings().all()
    logger.info(f"[list_images] Combined image query resulted in {len(image_results)} rows.") # Log final count

    # Format image results
    items_data = []
    for row in image_results:
        image_url = f"/uploads/{row.filename}"
        thumbnail_url = None
        if row.thumbnail_path:
            thumbnail_filename = os.path.basename(row.thumbnail_path)
            thumbnail_url = f"/uploads/{thumbnail_filename}"
        
        items_data.append({
            "type": "image", # Add type field
            "id": row.id,
            "user_id": row.user_id,
            "filename": row.filename,
            "original_filename": row.original_filename,
            "name": row.original_filename, # Use common name field for sorting
            "relative_path": row.relative_path,
            "path": image_url, # Keep existing path/url for images
            "url": image_url,
            "thumbnail_path": thumbnail_url,
            "width": row.width,
            "height": row.height,
            "file_size": row.file_size,
            "mime_type": row.mime_type,
            "scale_pixels": row.scale_pixels,
            "scale_real_world_value": row.scale_real_world_value,
            "scale_unit": row.scale_unit,
            "created_at": row.created_at,
            "updated_at": row.updated_at,
            "is_deleted": row.is_deleted,
            "is_owned": row.is_owned
        })

    # --- Query for Subfolders --- 
    
    # Determine the prefix to search for subfolders
    if relative_path is None:
        # Looking for root-level folders (paths without any '/')
        subfolder_filter = and_(
            models.Image.relative_path != None,
            models.Image.relative_path != '',
            ~models.Image.relative_path.contains('/')
        )
        # The full path IS the subfolder name in this case
        subfolder_path_expression = models.Image.relative_path 
    elif relative_path == '': # Explicitly handle root path "" request
         subfolder_filter = and_(
            models.Image.relative_path != None,
            models.Image.relative_path != '',
            ~models.Image.relative_path.contains('/')
        )
         subfolder_path_expression = models.Image.relative_path
    else:
        # Looking for subfolders within a specific path
        prefix = f"{relative_path}/"
        prefix_len = len(prefix)
        subfolder_filter = and_(
            models.Image.relative_path.startswith(prefix),
            # Ensure there's content after the prefix
            func.length(models.Image.relative_path) > prefix_len,
            # Ensure no further slashes after the immediate subfolder name
            func.strpos(func.substring(models.Image.relative_path, prefix_len + 1), '/') == 0 
        )
        # Extract the part after the prefix up to the next slash (or end of string)
        subfolder_path_expression = func.substring(
            models.Image.relative_path, 
            1, 
            prefix_len + func.coalesce(
                func.nullif(func.strpos(func.substring(models.Image.relative_path, prefix_len + 1), '/'), 0) -1,
                func.length(func.substring(models.Image.relative_path, prefix_len + 1))
            )
        )

    # Base query for subfolders (considering owned and shared access)
    # We need to check accessibility based on *any* image within that potential subfolder path
    accessible_subfolder_paths_stmt = (
        select(distinct(subfolder_path_expression).label("subfolder_full_path"))
        .select_from(models.Image)
        .outerjoin(models.SharedImageAccess, models.Image.id == models.SharedImageAccess.image_id)
        .where(models.Image.is_deleted == False)
        .where(subfolder_filter) 
        .where(or_( # User must own the image OR have shared access to it
            models.Image.user_id == user_id,
            models.SharedImageAccess.user_id == user_id
        ))
    )
    
    subfolder_results = db.execute(accessible_subfolder_paths_stmt).mappings().all()
    logger.info(f"Found {len(subfolder_results)} distinct accessible subfolders for path: '{relative_path if relative_path is not None else '<root>'}'.")

    # Format subfolder results
    for row in subfolder_results:
        full_path = row.subfolder_full_path
        if not full_path: continue # Skip if path is somehow empty
        # The name is the last part of the path
        name = full_path.split('/')[-1]
        items_data.append({
            "type": "folder", # Add type field
            "id": f"folder-{full_path}", # Create a unique ID for the folder item
            "name": name, # Use common name field for sorting
            "path": full_path, # The full path IS the identifier for folders
            "relative_path": full_path # Use relative_path for consistency if needed
            # Folders don't have image-specific fields like thumbnail, width etc.
        })

    # --- Final Sorting --- 
    # Sort folders first, then images. Within type, sort by name.
    def sort_key(item):
        is_folder = item['type'] == 'folder'
        return (not is_folder, item['name'].lower())

    items_data.sort(key=sort_key)

    return items_data

async def get_image(image_id: str, db: Session, user_id: str) -> Optional[Dict[str, Any]]:
    """Get image metadata by ID, ensuring the user has access to it."""
    db_image = crud_image.get_accessible_image_by_id(db=db, image_id=image_id, user_id=user_id)
    if not db_image:
        return None
    
    image_url = f"/uploads/{db_image.filename}"
    thumbnail_url = None
    if db_image.thumbnail_path:
        thumbnail_filename = os.path.basename(db_image.thumbnail_path)
        thumbnail_url = f"/uploads/{thumbnail_filename}"

    return {
        "id": db_image.id,
        "filename": db_image.filename,          # Server's unique filename (for URL construction)
        "original_filename": db_image.original_filename,  # User-visible display name 
        "relative_path": db_image.relative_path, # Add relative path for folder structure
        "thumbnail_path": thumbnail_url, # NEW: Return thumbnail URL
        "width": db_image.width,
        "height": db_image.height,
        "file_size": db_image.file_size,
        "path": image_url,
        "url": image_url,
        "mime_type": db_image.mime_type,
        "created_at": db_image.created_at.isoformat() if db_image.created_at else None,
        "updated_at": db_image.updated_at.isoformat() if db_image.updated_at else None, # Ensure this is included and formatted
        "is_deleted": db_image.is_deleted, # Ensure this is included
        "user_id": db_image.user_id, # Ensure this is included
        # Add scale information
        "scale_pixels": db_image.scale_pixels,
        "scale_real_world_value": db_image.scale_real_world_value,
        "scale_unit": db_image.scale_unit,
        # Add ownership information
        "is_owned": str(db_image.user_id) == user_id # Compare as strings if user_id is UUID
    }

async def apply_measurement_overlays(
    image_model: models.Image,
    measurements: List[models.Measurement]
) -> Tuple[bytes, str]:
    """
    Loads an image, draws the provided measurements onto it, and returns the image bytes and mime type.

    Args:
        image_model: The SQLAlchemy Image model object containing path information.
        measurements: A list of SQLAlchemy Measurement model objects.

    Returns:
        A tuple containing (image_bytes, mime_type).
    Raises:
        FileNotFoundError: If the original image file cannot be found.
        Exception: For any image processing errors.
    """
    image_path = image_model.path
    if not os.path.exists(image_path):
        logger.error(f"Image file for overlay not found at {image_path}")
        raise FileNotFoundError(f"Image file not found at {image_path}")

    try:
        # Load the original image using Pillow
        with PILImage.open(image_path) as img:
            # Ensure image is in a mode that allows drawing with color (e.g., RGB)
            if img.mode != 'RGB':
                img = img.convert('RGB')

            draw = ImageDraw.Draw(img)

            # Try to load a default font
            try:
                # Adjust path if needed, or use a system default font path
                font = ImageFont.truetype("arial.ttf", DEFAULT_FONT_SIZE)
            except IOError:
                logger.warning("Default font (arial.ttf) not found. Using Pillow's default font.")
                font = ImageFont.load_default()

            # Draw each measurement
            for measurement in measurements:
                points_data = measurement.points # This should be a list of dicts like [{'x': 10, 'y': 20}, ...]
                color = measurement.color or "#FF0000"
                label = measurement.label or f"{measurement.measurement_type[:4]}_{measurement.id[:4]}"
                value, unit = get_measurement_value(measurement) # Use imported util function

                if not points_data or not isinstance(points_data, list) or len(points_data) < 1:
                    logger.debug(f"Skipping measurement {measurement.id} for overlay: No valid points data.")
                    continue # Skip if no points or points are not a list

                # Convert points from [{'x': v, 'y': v}] to [(x, y), ...]
                try:
                    pil_points = [(p['x'], p['y']) for p in points_data]
                except (KeyError, TypeError) as e:
                     logger.warning(f"Skipping measurement {measurement.id} for overlay due to point format error: {e}")
                     continue

                # Draw based on measurement type
                m_type = measurement.measurement_type
                if m_type == 'distance' and len(pil_points) == 2:
                    draw.line(pil_points, fill=color, width=DEFAULT_LINE_WIDTH)
                    for p in pil_points:
                        draw.ellipse((p[0]-POINT_RADIUS, p[1]-POINT_RADIUS, p[0]+POINT_RADIUS, p[1]+POINT_RADIUS), fill=color)
                    mid_x = (pil_points[0][0] + pil_points[1][0]) / 2
                    mid_y = (pil_points[0][1] + pil_points[1][1]) / 2
                    text = f"{label}: {value:.2f} {unit}"
                    draw.text((mid_x + 5, mid_y + 5), text, fill=color, font=font)

                elif m_type == 'angle' and len(pil_points) == 3:
                    draw.line([pil_points[0], pil_points[1]], fill=color, width=DEFAULT_LINE_WIDTH)
                    draw.line([pil_points[1], pil_points[2]], fill=color, width=DEFAULT_LINE_WIDTH)
                    for p in pil_points:
                        draw.ellipse((p[0]-POINT_RADIUS, p[1]-POINT_RADIUS, p[0]+POINT_RADIUS, p[1]+POINT_RADIUS), fill=color)
                    text = f"{label}: {value:.1f}°"
                    draw.text((pil_points[1][0] + 5, pil_points[1][1] + 5), text, fill=color, font=font)

                elif m_type == 'path' and len(pil_points) >= 2:
                    draw.line(pil_points, fill=color, width=DEFAULT_LINE_WIDTH)
                    for p in pil_points:
                         draw.ellipse((p[0]-POINT_RADIUS, p[1]-POINT_RADIUS, p[0]+POINT_RADIUS, p[1]+POINT_RADIUS), fill=color)
                    text = f"{label}: {value:.2f} {unit}"
                    draw.text((pil_points[0][0] + 5, pil_points[0][1] + 5), text, fill=color, font=font)

                elif m_type == 'polygon' and len(pil_points) >= 3:
                    draw.line(pil_points + [pil_points[0]], fill=color, width=DEFAULT_LINE_WIDTH)
                    for p in pil_points:
                         draw.ellipse((p[0]-POINT_RADIUS, p[1]-POINT_RADIUS, p[0]+POINT_RADIUS, p[1]+POINT_RADIUS), fill=color)
                    # Label near the centroid? Using first point for now.
                    text = f"{label}: Area {value:.2f} {unit}" # Unit already includes ² if applicable
                    draw.text((pil_points[0][0] + 5, pil_points[0][1] + 5), text, fill=color, font=font)

                # Add drawing logic for other types if needed

            # Save the modified image to a bytes buffer
            img_byte_arr = io.BytesIO()
            # Determine output format based on original? Or default to PNG?
            output_format = "PNG" # PNG supports transparency and is generally good
            mime_type = "image/png"
            img.save(img_byte_arr, format=output_format)
            img_bytes = img_byte_arr.getvalue()

            logger.info(f"Successfully generated overlay image for {image_model.id}")
            return img_bytes, mime_type

    except FileNotFoundError as fnf_error:
         # Already logged above, re-raise
         raise fnf_error
    except Exception as e:
        logger.error(f"Error processing image {image_path} for overlays: {e}", exc_info=True)
        raise # Re-raise the exception to be caught by the endpoint

async def hard_delete_image(image_id: str, db: Session, user_id: str) -> bool:
    """
    Hard delete an image (DB record, files), ensuring ownership.
    Uses FileManager for file operations.
    (Moved from image_management_service.py)
    """
    # Instantiate FileManager here
    file_manager = FileManager(db)

    # 1. Get image record & verify ownership
    db_image = crud_image.get_accessible_image_by_id(db=db, image_id=image_id, user_id=user_id)
    if not db_image:
        logger.warning(f"User {user_id} attempted hard delete on non-existent/inaccessible image {image_id}.")
        return False # Image not found or not accessible
    if str(db_image.user_id) != user_id:
        logger.warning(f"User {user_id} attempted hard delete on image {image_id} without ownership.")
        return False # Strict check for owner

    # 2. Get file paths (convert to Path objects)
    modifiable_path = Path(db_image.path) if db_image.path else None
    original_path = Path(db_image.original_path) if db_image.original_path else None
    thumbnail_path = Path(db_image.thumbnail_path) if db_image.thumbnail_path else None

    if not modifiable_path:
        logger.error(f"Cannot hard delete image {image_id}: main file path is missing in DB record.")
        return False

    try:
        # 3. Delete from database first
        logger.info(f"Deleting DB record for image {image_id}...")
        db.delete(db_image)
        db.commit()
        logger.info(f"DB record for image {image_id} deleted.")

        # 4. Delete files using FileManager after successful DB deletion
        logger.info(f"Deleting files for image {image_id} using FileManager...")
        delete_results = file_manager.delete_image_files(
            modifiable_path=modifiable_path,
            original_path=original_path,
            thumbnail_path=thumbnail_path
        )
        logger.info(f"File deletion results for {image_id}: {delete_results}")
        return True

    except Exception as e:
        logger.error(f"Error during hard delete process for image {image_id}: {e}", exc_info=True)
        try:
            db.rollback()
            logger.info(f"DB rollback successful for image {image_id} during hard delete failure.")
        except Exception as rb_exc:
            logger.error(f"DB rollback failed during hard delete failure handling for image {image_id}: {rb_exc}")
        return False

