from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Path, status
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.db import models
from app.schemas import measurement_task as schemas
from app.crud import crud_task, crud_user, crud_msop 
from app.core import security
from app.core.enums import UserRole, TaskStatusEnum

router = APIRouter(
    prefix="/api/v1/measurement-tasks",
    tags=["measurement-tasks"],
    responses={404: {"description": "Not found"}},
)

def check_create_task_permissions(current_user: models.User):
    """Check if the user has permission to create tasks."""
    if current_user.role not in [UserRole.ADMIN, UserRole.ENGINEER]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Insufficient permissions. Only Admin and Engineer roles can create tasks."
        )

def check_task_access(db: Session, current_user: models.User, task_id: str, admin_only: bool = False):
    """
    Check if the current user has access to the specified task.
    
    Args:
        db: Database session
        current_user: The current user
        task_id: The ID of the task to check
        admin_only: If True, only admins can access the task
    
    Returns:
        The task if the user has access
    
    Raises:
        HTTPException: If the task doesn't exist or the user doesn't have access
    """
    task = crud_task.get_task(db, task_id)
    if not task:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Task with ID {task_id} not found"
        )
    
    if admin_only and current_user.role != UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only administrators can perform this action"
        )
    
    # Check if the user is the assigner, assignee, or an admin
    if current_user.role != UserRole.ADMIN and current_user.id != task.assigner_id and current_user.id != task.assignee_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You don't have permission to access this task"
        )
    
    return task

@router.post("/", response_model=schemas.Task, status_code=status.HTTP_201_CREATED)
def create_measurement_task(
    task: schemas.TaskCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_active_user)
):
    """
    Create a new measurement task.
    
    This endpoint allows Engineer and Admin users to create measurement tasks
    by assigning an mSOP to a folder of images and delegating to a specific user.
    """
    # Check if the user has permission to create tasks
    check_create_task_permissions(current_user)
    
    # Verify the mSOP exists
    msop = crud_msop.get_msop(db, task.msop_id)
    if not msop:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"mSOP with ID {task.msop_id} not found"
        )
    
    # Verify the assignee exists
    assignee = crud_user.get_user(db, task.assignee_id)
    if not assignee:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User with ID {task.assignee_id} not found"
        )
    
    # Create the task
    db_task = crud_task.create_task(db, task, current_user.id)
    
    # Note: In a real implementation, you might want to:
    # 1. Verify the folder exists and contains images
    # 2. Grant the assignee access to the folder
    # 3. Send a notification to the assignee
    
    return db_task

@router.get("/", response_model=List[schemas.Task])
def list_measurement_tasks(
    assignee_id: Optional[str] = None,
    assigner_id: Optional[str] = None,
    status: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_active_user)
):
    """
    List measurement tasks with optional filtering.
    
    Engineers and Admins can see all tasks or filter by assignee, assigner, or status.
    Operators can only see tasks assigned to them.
    """
    if current_user.role == UserRole.OPERATOR:
        # Operators can only see their own tasks
        return crud_task.get_tasks_by_assignee(db, current_user.id, status)
    
    if assignee_id:
        # Filter by assignee
        return crud_task.get_tasks_by_assignee(db, assignee_id, status)
    elif assigner_id:
        # Filter by assigner
        return crud_task.get_tasks_by_assigner(db, assigner_id, status)
    else:
        # No filtering - return all tasks for admin/engineer
        query = db.query(models.MeasurementTask)
        if status:
            query = query.filter(models.MeasurementTask.status == status)
        return query.order_by(models.MeasurementTask.created_at.desc()).all()

@router.get("/{task_id}", response_model=schemas.Task)
def get_measurement_task(
    task_id: str = Path(..., description="The ID of the task to retrieve"),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_active_user)
):
    """
    Get a specific measurement task by ID.
    
    Users can only access tasks they assigned or are assigned to.
    Admins can access any task.
    """
    task = check_task_access(db, current_user, task_id)
    return task

@router.put("/{task_id}/status", response_model=schemas.Task)
def update_task_status(
    status_update: schemas.TaskStatusUpdate,
    task_id: str = Path(..., description="The ID of the task to update"),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_active_user)
):
    """
    Update the status of a measurement task.
    
    The assignee can update the status to:
    - IN_PROGRESS (when starting work)
    - PENDING_REVIEW (when completed)
    
    The assigner can update the status to:
    - COMPLETED (when reviewing and approving)
    - REJECTED (when reviewing and rejecting)
    
    Admins can update to any status.
    """
    task = check_task_access(db, current_user, task_id)
    
    # Check status transition permissions based on user role
    if current_user.role != UserRole.ADMIN:
        valid_transitions = {
            # Assignee can transition to these statuses
            task.assignee_id: [TaskStatusEnum.IN_PROGRESS, TaskStatusEnum.PENDING_REVIEW],
            # Assigner can transition to these statuses
            task.assigner_id: [TaskStatusEnum.COMPLETED, TaskStatusEnum.REJECTED]
        }
        
        # Check if the user has permission for this transition
        if current_user.id in valid_transitions:
            if status_update.status not in [s.value for s in valid_transitions[current_user.id]]:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail=f"You don't have permission to update the status to {status_update.status}"
                )
        else:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You don't have permission to update this task's status"
            )
    
    # Update the task status
    updated_task = crud_task.update_task_status(db, task_id, status_update)
    if not updated_task:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Task with ID {task_id} not found"
        )
    
    return updated_task

@router.delete("/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_measurement_task(
    task_id: str = Path(..., description="The ID of the task to delete"),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(security.get_current_active_user)
):
    """
    Delete a measurement task.
    
    Only Admins and the original assigner (if they're an Engineer) can delete tasks.
    """
    task = check_task_access(db, current_user, task_id)
    
    # Check delete permissions
    if current_user.role != UserRole.ADMIN and (current_user.id != task.assigner_id or current_user.role != UserRole.ENGINEER):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only administrators or the original assigner (if they're an Engineer) can delete tasks"
        )
    
    result = crud_task.delete_task(db, task_id)
    if not result:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Task with ID {task_id} not found"
        )
    
    # No content return for successful deletion 