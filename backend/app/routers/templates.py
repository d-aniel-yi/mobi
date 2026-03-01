from typing import List, Optional
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db import models
from app.schemas import template as template_schemas
from app.crud import crud_template
from app.db.database import get_db
from app.services import auth as auth_service

router = APIRouter()

@router.post("/", response_model=template_schemas.Template, status_code=status.HTTP_201_CREATED)
def create_image_template(
    *, # Enforces keyword-only arguments after this
    db: Session = Depends(get_db),
    template_in: template_schemas.TemplateCreate,
    current_user: models.User = Depends(auth_service.get_current_active_user)
):
    """
    Create new image template.
    """
    template = crud_template.create_template(
        db=db, obj_in=template_in, user_id=current_user.id
    )
    return template

@router.get("/", response_model=List[template_schemas.Template])
def read_image_templates(
    db: Session = Depends(get_db),
    skip: int = 0,
    limit: int = 100,
    current_user: models.User = Depends(auth_service.get_current_active_user)
):
    """
    Retrieve image templates for the current user.
    """
    templates = crud_template.get_templates_by_user(
        db=db, user_id=current_user.id, skip=skip, limit=limit
    )
    return templates

@router.get("/{template_id}", response_model=template_schemas.Template)
def read_image_template(
    *, # Enforces keyword-only arguments after this
    db: Session = Depends(get_db),
    template_id: uuid.UUID,
    current_user: models.User = Depends(auth_service.get_current_active_user)
):
    """
    Get image template by ID.
    """
    template = crud_template.get_template(db=db, template_id=template_id)
    if not template:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image template not found")
    if template.user_id != str(current_user.id):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not enough permissions")
    return template

@router.delete("/{template_id}", response_model=template_schemas.Template)
def delete_image_template(
    *, # Enforces keyword-only arguments after this
    db: Session = Depends(get_db),
    template_id: uuid.UUID,
    current_user: models.User = Depends(auth_service.get_current_active_user)
):
    """
    Delete an image template.
    """
    template = crud_template.get_template(db=db, template_id=template_id) # First check if it exists
    if not template:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image template not found")
    if template.user_id != str(current_user.id):
        # This check is also implicitly handled by crud_template.delete_template, but explicit check here is good for immediate feedback
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not enough permissions")
    
    deleted_template = crud_template.delete_template(db=db, template_id=template_id, user_id=current_user.id)
    if not deleted_template: # Should not happen if above checks pass, but good for robustness
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Image template not found or not owned by user")
    return deleted_template 