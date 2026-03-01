from sqlalchemy.orm import Session
from typing import List, Optional
from uuid import UUID
from sqlalchemy import or_, func, and_
import datetime
from sqlalchemy.exc import IntegrityError

from app.db import models
from app.schemas import image as image_schema # Use schemas from image.py
import uuid
import logging

logger = logging.getLogger(__name__)

def create_image(db: Session, image: image_schema.ImageCreate, user_id: str) -> models.Image:
    """Create a new image record in the database."""
    logger.info(f"[CRUD] Creating image record for user {user_id} with filename: {image.filename}, original: {image.original_filename}")
    logger.debug(f"[CRUD] Full image data: {image.model_dump()}")
    
    logger.debug(f"[CRUD DEBUG] Creating image record:")
    logger.debug(f"[CRUD DEBUG]   Input relative_path: '{image.relative_path}'")
    logger.debug(f"[CRUD DEBUG]   Input relative_path type: {type(image.relative_path)}")
    logger.debug(f"[CRUD DEBUG]   Input original_filename: '{image.original_filename}'")
    
    db_image = models.Image(
        id=str(uuid.uuid4()),  # Generate UUID and CONVERT TO STRING immediately
        filename=image.filename,
        original_filename=image.original_filename or image.filename, # Use filename if original not provided
        path=image.path,
        original_path=image.original_path, # Save original path
        thumbnail_path=image.thumbnail_path,
        relative_path=image.relative_path,
        width=image.width,
        height=image.height,
        original_width=image.original_width if image.original_width is not None else image.width, # Use current if not provided
        original_height=image.original_height if image.original_height is not None else image.height, # Use current if not provided
        current_rotation_angle=0.0, # Initialize rotation
        file_size=image.file_size,
        mime_type=image.mime_type,
        user_id=user_id, # User ID passed separately
        # Let the DB defaults handle created_at and updated_at
        # created_at=datetime.datetime.now(datetime.timezone.utc),
        # updated_at=datetime.datetime.now(datetime.timezone.utc)
    )
    
    logger.debug(f"[CRUD DEBUG] Created model instance:")
    logger.debug(f"[CRUD DEBUG]   Model relative_path: '{db_image.relative_path}'")
    logger.debug(f"[CRUD DEBUG]   Model relative_path type: {type(db_image.relative_path)}")
    logger.debug(f"[CRUD DEBUG]   Model ID: {db_image.id}")
    
    db.add(db_image)
    try:
        db.commit()
        db.refresh(db_image)
        
        logger.debug(f"[CRUD DEBUG] After commit and refresh:")
        logger.debug(f"[CRUD DEBUG]   Final relative_path: '{db_image.relative_path}'")
        logger.debug(f"[CRUD DEBUG]   Final relative_path type: {type(db_image.relative_path)}")
        logger.debug(f"[CRUD DEBUG]   Final ID: {db_image.id}")
        
        logger.info(f"[CRUD] Successfully created image record with ID: {db_image.id}")
        return db_image
    except IntegrityError as e:
        db.rollback()
        logger.error(f"[CRUD] Integrity error creating image record: {e}")
        # Potentially check if it's a duplicate path error
        if "unique constraint" in str(e).lower():
             raise ValueError(f"An image with path '{image.path}' or original path '{image.original_path}' or thumbnail path '{image.thumbnail_path}' might already exist.")
        raise # Re-raise other integrity errors
    except Exception as e:
        db.rollback()
        logger.error(f"[CRUD] Error creating image record: {e}", exc_info=True)
        raise

    """Gets a specific image by ID, ensuring it belongs to the user."""
    return db.query(models.Image).filter(
        models.Image.id == image_id, 
        models.Image.user_id == user_id,
        models.Image.is_deleted == False # Exclude deleted images
    ).first()

def get_accessible_image_by_id(db: Session, image_id: UUID, user_id: str) -> Optional[models.Image]:
    """
    Gets a specific image by ID, allowing access if:
    1. The user owns the image OR
    2. The image is shared with the user via SharedImageAccess
    """
    image_id_str = str(image_id) # Convert UUID to string for comparison

    # Build a query to check both ownership and shared access
    query = (
        db.query(models.Image)
        .outerjoin(
            models.SharedImageAccess,
            models.Image.id == models.SharedImageAccess.image_id
        )
        .filter(models.Image.id == image_id_str) # Use string form
        .filter(models.Image.is_deleted == False)
        .filter(
            # User owns the image OR has shared access
            or_(
                models.Image.user_id == user_id,
                and_(
                    models.SharedImageAccess.user_id == user_id,
                    models.SharedImageAccess.image_id == image_id_str # Use string form
                )
            )
        )
    )
    return query.first()

def get_images_by_user(db: Session, user_id: str, skip: int = 0, limit: int = 100) -> List[models.Image]:
    """Gets a list of images belonging to a specific user."""
    return db.query(models.Image).filter(
        models.Image.user_id == user_id,
        models.Image.is_deleted == False # Exclude deleted images
    ).offset(skip).limit(limit).all()

def update_image(db: Session, image_id: str, image_update: image_schema.Image, user_id: str) -> Optional[models.Image]:
    """Updates an image, ensuring ownership. (Placeholder - adjust fields as needed)"""
    db_image = get_accessible_image_by_id(db, image_id, user_id)
    if not db_image:
        return None
    
    # Update fields from image_update schema (only update provided fields)
    update_data = image_update.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(db_image, key, value)
        
    db.commit()
    db.refresh(db_image)
    return db_image

def update_image_scale(db: Session, image_id: str, scale_data: image_schema.ImageScaleUpdate, user_id: str) -> Optional[models.Image]:
    """Updates the scale information for a specific image, ensuring ownership."""
    db_image = get_accessible_image_by_id(db, image_id, user_id)
    if not db_image:
        return None # Image not found or user does not own it

    # Update scale fields
    db_image.scale_pixels = scale_data.scale_pixels
    db_image.scale_real_world_value = scale_data.scale_real_world_value
    db_image.scale_unit = scale_data.scale_unit
    
    db.commit()
    db.refresh(db_image)
    return db_image

def delete_image(db: Session, image_id: str, user_id: str) -> Optional[models.Image]:
    """Marks an image as deleted, ensuring ownership."""
    db_image = get_accessible_image_by_id(db, image_id, user_id)
    if not db_image:
        return None
    
    # Soft delete
    db_image.is_deleted = True 
    db.commit()
    db.refresh(db_image)
    return db_image



def rename_image(db: Session, image_id: str, new_filename: str, user_id: str) -> Optional[models.Image]:
    """Renames an image, ensuring ownership."""
    db_image = get_accessible_image_by_id(db, image_id, user_id)
    if not db_image:
        return None
    
    # Just update the original_filename (display name), not the actual filename on disk
    db_image.original_filename = new_filename
    
    db.commit()
    db.refresh(db_image)
    return db_image

def get_images_by_folder(db: Session, user_id: str, folder_path: str) -> List[models.Image]:
    """
    Retrieve all images in a specific folder for a user.
    
    Parameters:
    - db: Database session
    - user_id: User ID who owns the images
    - folder_path: The folder path to match
    
    Returns:
    - List of Image models that match the folder path
    """
    # For exact match (useful for root folders)
    if not folder_path or folder_path == '':
        # Empty folder path = root level (no folder)
        return db.query(models.Image).filter(
            models.Image.user_id == user_id,
            or_(
                models.Image.relative_path == None,
                models.Image.relative_path == ''
            ),
            models.Image.is_deleted == False
        ).all()
    
    # For nested folder matching, we need to check prefix
    # This query finds all images where:
    # 1. relative_path exactly matches folder_path OR
    # 2. relative_path starts with folder_path followed by a slash
    return db.query(models.Image).filter(
        models.Image.user_id == user_id,
        or_(
            models.Image.relative_path == folder_path,
            models.Image.relative_path.like(f"{folder_path}/%")
        ),
        models.Image.is_deleted == False
    ).all()

def get_images_by_ids(db: Session, image_ids: list, user_id: str):
    """Return all images for the given image IDs that the user has access to (owned or shared)."""
    return db.query(models.Image).filter(
        models.Image.id.in_(image_ids),
        or_(
            models.Image.user_id == user_id,
            models.Image.id.in_(
                db.query(models.SharedImageAccess.image_id)
                .filter(
                    models.SharedImageAccess.user_id == user_id,
                    models.SharedImageAccess.image_id.in_(image_ids)
                )
            )
        ),
        models.Image.is_deleted == False
    ).all() 