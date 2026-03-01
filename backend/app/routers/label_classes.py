from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List, Any, Dict

from app import crud
from app.db import models
from app.schemas.label_class import LabelClass, LabelClassCreate, LabelClassUpdate
from app.db.database import get_db
from app.services.auth import get_current_active_user

router = APIRouter()

@router.post("/", response_model=LabelClass)
def create_label_class(
    *,
    db: Session = Depends(get_db),
    label_class_in: LabelClassCreate,
    current_user: models.User = Depends(get_current_active_user),
) -> Any:
    """
    Create new label class.
    """
    label_class = crud.label_class.create_with_owner(db=db, obj_in=label_class_in, user_id=current_user.id)
    return label_class

@router.get("/", response_model=Dict[str, List[LabelClass]])
def read_label_classes(
    db: Session = Depends(get_db),
    skip: int = 0,
    limit: int = 100,
    current_user: models.User = Depends(get_current_active_user),
) -> Any:
    """
    Retrieve label classes for the current user.
    """
    label_classes = crud.label_class.get_multi_by_owner(db, user_id=current_user.id, skip=skip, limit=limit)
    return {"classes": label_classes}

@router.get("/{id}", response_model=LabelClass)
def read_label_class(
    *,
    db: Session = Depends(get_db),
    id: str,
    current_user: models.User = Depends(get_current_active_user),
) -> Any:
    """
    Get label class by ID.
    """
    label_class = crud.label_class.get(db=db, id=id, user_id=current_user.id)
    if not label_class:
        raise HTTPException(status_code=404, detail="LabelClass not found")
    return label_class

@router.put("/{id}", response_model=LabelClass)
def update_label_class(
    *,
    db: Session = Depends(get_db),
    id: str,
    label_class_in: LabelClassUpdate,
    current_user: models.User = Depends(get_current_active_user),
) -> Any:
    """
    Update a label class.
    """
    label_class = crud.label_class.get(db=db, id=id, user_id=current_user.id)
    if not label_class:
        raise HTTPException(status_code=404, detail="LabelClass not found")
    label_class = crud.label_class.update(db=db, db_obj=label_class, obj_in=label_class_in)
    return label_class

@router.delete("/{id}", response_model=LabelClass)
def delete_label_class(
    *,
    db: Session = Depends(get_db),
    id: str,
    current_user: models.User = Depends(get_current_active_user),
) -> Any:
    """
    Delete a label class.
    """
    label_class = crud.label_class.get(db=db, id=id, user_id=current_user.id)
    if not label_class:
        raise HTTPException(status_code=404, detail="LabelClass not found")
    label_class = crud.label_class.remove(db=db, id=id, user_id=current_user.id)
    return label_class
