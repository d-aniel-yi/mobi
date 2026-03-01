from sqlalchemy.orm import Session
from typing import List, Optional, Dict, Any
import uuid

from app.db import models
from app.schemas import image_metadata as image_metadata_schema
from app.crud.crud_image import get_accessible_image_by_id

def create_image_metadata(db: Session, image_id: str, key: str, value: Any, user_id: str) -> Optional[models.ImageMetadata]:
    """
    Create a new metadata entry for an image, ensuring the user has access to the image.
    """
    # First, verify the user can access this image
    db_image = get_accessible_image_by_id(db=db, image_id=uuid.UUID(image_id), user_id=user_id)
    if not db_image:
        return None  # Or raise an exception

    db_metadata = models.ImageMetadata(
        id=str(uuid.uuid4()),
        image_id=image_id,
        key=key,
        value=value
    )
    db.add(db_metadata)
    db.commit()
    db.refresh(db_metadata)
    return db_metadata

def get_metadata_by_image_id(db: Session, image_id: str, user_id: str) -> List[models.ImageMetadata]:
    """
    Get all metadata for a specific image, ensuring the user has access.
    """
    # Verify user access to the image
    db_image = get_accessible_image_by_id(db=db, image_id=uuid.UUID(image_id), user_id=user_id)
    if not db_image:
        return []

    return db.query(models.ImageMetadata).filter(models.ImageMetadata.image_id == image_id).all()

def get_metadata_by_key(db: Session, image_id: str, key: str, user_id: str) -> Optional[models.ImageMetadata]:
    """
    Get a specific metadata entry by key for an image, ensuring the user has access.
    """
    # Verify user access to the image
    db_image = get_accessible_image_by_id(db=db, image_id=uuid.UUID(image_id), user_id=user_id)
    if not db_image:
        return None
        
    return db.query(models.ImageMetadata).filter(
        models.ImageMetadata.image_id == image_id,
        models.ImageMetadata.key == key
    ).first()

def bulk_create_image_metadata(db: Session, metadata_list: List[image_metadata_schema.ImageMetadataCreate], user_id: str) -> List[models.ImageMetadata]:
    """
    Create multiple metadata entries for one or more images in a single transaction.
    Assumes all images have been verified for user access beforehand.
    """
    db_metadata_list = []
    for metadata_item in metadata_list:
        # Note: This assumes the calling service has already verified access to the image.
        db_metadata = models.ImageMetadata(
            id=str(uuid.uuid4()),
            image_id=metadata_item.image_id,
            key=metadata_item.key,
            value=metadata_item.value
        )
        db_metadata_list.append(db_metadata)
    
    db.add_all(db_metadata_list)
    db.commit()
    # Note: db.refresh() cannot be used on a list with most DBAPI drivers.
    # The returned objects will not have the latest state from the DB (like auto-generated created_at).
    # This is usually acceptable for bulk creation.
    return db_metadata_list 