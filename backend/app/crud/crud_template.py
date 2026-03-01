from typing import List, Optional, Union
import uuid
import base64
import io

import cv2
import numpy as np
from sqlalchemy.orm import Session
from sqlalchemy import delete # Added for delete operation

from app.db import models # Adjusted import
from app.schemas import template as template_schemas # Adjusted import for clarity
from fastapi import HTTPException # For error handling


def get_template(db: Session, template_id: uuid.UUID) -> Optional[models.ImageTemplate]:
    return db.query(models.ImageTemplate).filter(models.ImageTemplate.id == str(template_id)).first()

def get_templates_by_user(
    db: Session, *, user_id: uuid.UUID, skip: int = 0, limit: int = 100
) -> List[models.ImageTemplate]:
    return (
        db.query(models.ImageTemplate)
        .filter(models.ImageTemplate.user_id == str(user_id))
        .offset(skip)
        .limit(limit)
        .all()
    )

def create_template(
    db: Session, *, obj_in: template_schemas.TemplateCreate, user_id: uuid.UUID
) -> models.ImageTemplate:
    # Fetch the source image
    source_image = db.query(models.Image).filter(
        models.Image.id == str(obj_in.source_image_id),
        models.Image.user_id == str(user_id)
    ).first()

    if not source_image:
        raise HTTPException(status_code=404, detail="Source image not found or access denied")

    # Load the image data using OpenCV
    # Assuming source_image.path stores the absolute path or a path that cv2 can read
    img_data = cv2.imread(source_image.path)
    if img_data is None:
        raise HTTPException(status_code=500, detail="Could not read source image file")

    # Define ROI
    x, y, w, h = obj_in.template_roi_x, obj_in.template_roi_y, obj_in.template_roi_width, obj_in.template_roi_height

    # Ensure ROI is within image bounds
    img_height, img_width = img_data.shape[:2]
    if not (0 <= x < img_width and 0 <= y < img_height and x + w <= img_width and y + h <= img_height and w > 0 and h > 0):
        raise HTTPException(status_code=400, detail="Invalid ROI for template creation")
        
    # Crop the image
    cropped_template_img = img_data[y:y+h, x:x+w]

    # Encode to base64
    _, buffer = cv2.imencode('.jpg', cropped_template_img)
    if buffer is None:
        raise HTTPException(status_code=500, detail="Could not encode template image")
        
    template_data_base64 = base64.b64encode(buffer).decode('utf-8')

    db_obj = models.ImageTemplate(
        **obj_in.model_dump(),
        user_id=str(user_id),
        id=str(uuid.uuid4()),
        template_data_base64=template_data_base64 # Store the base64 string
    )
    db_obj.source_image_id = str(obj_in.source_image_id)

    db.add(db_obj)
    db.commit()
    db.refresh(db_obj)
    return db_obj

def delete_template(db: Session, *, template_id: uuid.UUID, user_id: uuid.UUID) -> Optional[models.ImageTemplate]:
    # First, retrieve the template to ensure it exists and belongs to the user
    db_obj = (
        db.query(models.ImageTemplate)
        .filter(models.ImageTemplate.id == str(template_id), models.ImageTemplate.user_id == str(user_id))
        .first()
    )
    if not db_obj:
        return None

    # If found and ownership verified, proceed with deletion
    # Using sqlalchemy.delete for a more direct deletion statement if preferred,
    # otherwise, db.delete(db_obj) followed by db.commit() is also standard.
    stmt = (
        delete(models.ImageTemplate)
        .where(models.ImageTemplate.id == str(template_id))
        .where(models.ImageTemplate.user_id == str(user_id)) # Ensure deletion is scoped to the user
    )
    db.execute(stmt)
    db.commit()
    # After deletion, the object db_obj is no longer in the session and cannot be returned directly as refreshed.
    # The convention is often to return the object that was deleted (before flushing the delete) or None/True.
    # Returning the object as it was before deletion for confirmation, or simply return True.
    return db_obj # Return the object that was marked for deletion 