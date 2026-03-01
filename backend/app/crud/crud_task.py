from typing import List, Optional, Dict, Any, Union
from sqlalchemy.orm import Session
from sqlalchemy import and_, or_, func

from app.db import models
from app.schemas import measurement_task as schemas
from app.core.enums import TaskStatusEnum

def create_task(db: Session, task: schemas.TaskCreate, assigner_id: str) -> models.MeasurementTask:
    """
    Create a new measurement task and associated image access permissions.
    
    Args:
        db: Database session
        task: Task creation data
        assigner_id: ID of the user creating the task
    
    Returns:
        The created task
    """
    # 1. Create the MeasurementTask record
    db_task = models.MeasurementTask(
        name=task.name,
        msop_id=task.msop_id,
        assignee_id=task.assignee_id,
        assigner_id=assigner_id,
        folder_path=task.folder_path, # Assumes validated folder_path (no trailing slash)
        status=TaskStatusEnum.ASSIGNED
    )
    db.add(db_task)
    # We need to flush to get the db_task.id before creating shares
    db.flush() 

    # 2. Find images in the specified folder owned by the assigner
    # Ensure path matching logic is robust
    # Handle root folder case (folder_path might be empty string or similar)
    if task.folder_path == "":
        # Root folder: Match images with NULL or empty relative_path
        image_query = db.query(models.Image.id).filter(
            models.Image.user_id == assigner_id,
            or_(
                models.Image.relative_path == None,
                models.Image.relative_path == ''
            )
        )
    else:
        # Subfolder: Match images where relative_path starts with folder_path + '/'
        # Ensure folder_path doesn't have a trailing slash from validation
        folder_prefix = task.folder_path + '/'
        image_query = db.query(models.Image.id).filter(
            models.Image.user_id == assigner_id,
            models.Image.relative_path.like(f"{folder_prefix}%") 
        )
    
    folder_image_ids = [img_id for img_id, in image_query.all()]

    # 3. Create SharedImageAccess records for each image found
    if folder_image_ids:
        share_records = []
        for image_id in folder_image_ids:
            share_records.append(
                models.SharedImageAccess(
                    image_id=image_id,
                    user_id=task.assignee_id, # Grant access to the assignee
                    granted_by_user_id=assigner_id,
                    task_id=db_task.id # Link to the created task
                )
            )
        db.add_all(share_records)
        
    # 4. Commit transaction and refresh the task object
    db.commit()
    db.refresh(db_task)
    return db_task

def get_task(db: Session, task_id: str) -> Optional[models.MeasurementTask]:
    """
    Get a specific task by ID.
    
    Args:
        db: Database session
        task_id: ID of the task to retrieve
    
    Returns:
        The task if found, None otherwise
    """
    return db.query(models.MeasurementTask).filter(models.MeasurementTask.id == task_id).first()

def get_tasks_by_assignee(db: Session, assignee_id: str, status: Optional[str] = None) -> List[models.MeasurementTask]:
    """
    Get tasks assigned to a specific user, optionally filtered by status.
    
    Args:
        db: Database session
        assignee_id: ID of the assignee user
        status: Optional status filter
    
    Returns:
        List of tasks assigned to the user
    """
    query = db.query(models.MeasurementTask).filter(models.MeasurementTask.assignee_id == assignee_id)
    if status:
        query = query.filter(models.MeasurementTask.status == status)
    return query.order_by(models.MeasurementTask.created_at.desc()).all()

def get_tasks_by_assigner(db: Session, assigner_id: str, status: Optional[str] = None) -> List[models.MeasurementTask]:
    """
    Get tasks created by a specific user, optionally filtered by status.
    
    Args:
        db: Database session
        assigner_id: ID of the assigner user
        status: Optional status filter
    
    Returns:
        List of tasks created by the user
    """
    query = db.query(models.MeasurementTask).filter(models.MeasurementTask.assigner_id == assigner_id)
    if status:
        query = query.filter(models.MeasurementTask.status == status)
    return query.order_by(models.MeasurementTask.created_at.desc()).all()

def get_tasks_by_user(db: Session, user_id: str, status: Optional[str] = None) -> List[models.MeasurementTask]:
    """
    Get tasks either assigned to or created by a specific user, optionally filtered by status.
    
    Args:
        db: Database session
        user_id: ID of the user
        status: Optional status filter
    
    Returns:
        List of tasks related to the user
    """
    query = db.query(models.MeasurementTask).filter(
        or_(
            models.MeasurementTask.assignee_id == user_id,
            models.MeasurementTask.assigner_id == user_id
        )
    )
    if status:
        query = query.filter(models.MeasurementTask.status == status)
    return query.order_by(models.MeasurementTask.created_at.desc()).all()

def update_task_status(db: Session, task_id: str, status_update: schemas.TaskStatusUpdate) -> Optional[models.MeasurementTask]:
    """
    Update the status of a task.
    
    Args:
        db: Database session
        task_id: ID of the task to update
        status_update: New status and optional feedback
    
    Returns:
        The updated task if found, None otherwise
    """
    db_task = get_task(db, task_id)
    if not db_task:
        return None
    
    db_task.status = status_update.status
    
    # If status is completed, set the completed_at timestamp
    if status_update.status == TaskStatusEnum.COMPLETED:
        from datetime import datetime
        db_task.completed_at = datetime.utcnow()
    
    # If status is rejected, set the rejection feedback
    if status_update.status == TaskStatusEnum.REJECTED and status_update.rejection_feedback:
        db_task.rejection_feedback = status_update.rejection_feedback
    
    db.commit()
    db.refresh(db_task)
    return db_task

def delete_task(db: Session, task_id: str) -> bool:
    """
    Delete a task by ID.
    
    Args:
        db: Database session
        task_id: ID of the task to delete
    
    Returns:
        True if task was deleted, False if task was not found
    """
    db_task = get_task(db, task_id)
    if not db_task:
        return False
    
    db.delete(db_task)
    db.commit()
    return True 