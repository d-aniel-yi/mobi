from sqlalchemy.orm import Session
from typing import List, Optional

from app.db import models
from app.schemas.label_class import LabelClassCreate, LabelClassUpdate

# Get a single label class by ID, ensuring it belongs to the user
def get(db: Session, id: str, user_id: str) -> Optional[models.LabelClass]:
    return db.query(models.LabelClass).filter(models.LabelClass.id == id, models.LabelClass.user_id == user_id).first()

def get_label_classes_by_ids(db: Session, class_ids: List[int], user_id: str) -> List[models.LabelClass]:
    """
    Fetches a list of label classes by their IDs, ensuring they belong to the specified user.
    """
    if not class_ids:
        return []
    return db.query(models.LabelClass).filter(
        models.LabelClass.id.in_(class_ids),
        models.LabelClass.user_id == user_id
    ).all()

# Get all label classes for a specific user
def get_multi_by_owner(db: Session, user_id: str, skip: int = 0, limit: int = 100) -> List[models.LabelClass]:
    return db.query(models.LabelClass).filter(models.LabelClass.user_id == user_id).offset(skip).limit(limit).all()

# Create a new label class for a user
def create_with_owner(db: Session, *, obj_in: LabelClassCreate, user_id: str) -> models.LabelClass:
    db_obj = models.LabelClass(**obj_in.model_dump(), user_id=user_id)
    db.add(db_obj)
    db.commit()
    db.refresh(db_obj)
    return db_obj

# Update a user's label class
def update(db: Session, *, db_obj: models.LabelClass, obj_in: LabelClassUpdate) -> models.LabelClass:
    update_data = obj_in.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(db_obj, field, value)
    
    db.add(db_obj)
    db.commit()
    db.refresh(db_obj)
    return db_obj

# Remove a label class
def remove(db: Session, *, id: str, user_id: str) -> Optional[models.LabelClass]:
    db_obj = db.query(models.LabelClass).filter(models.LabelClass.id == id, models.LabelClass.user_id == user_id).first()
    if db_obj:
        db.delete(db_obj)
        db.commit()
    return db_obj
