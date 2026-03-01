from typing import Optional, List
from datetime import datetime
from pydantic import BaseModel, Field, validator

from app.core.enums import TaskStatusEnum

# Base model for TaskCreate (used for input validation)
class TaskCreateBase(BaseModel):
    msop_id: str = Field(..., description="ID of the mSOP to assign")
    folder_path: str = Field(..., description="Path to the folder containing images for the task")
    name: Optional[str] = Field(None, description="Optional name for the task")

# User-provided data for task creation
class TaskCreate(TaskCreateBase):
    assignee_id: str = Field(..., description="ID of the user to whom the task is assigned")
    
    @validator('folder_path')
    def validate_folder_path(cls, v):
        # Remove trailing slash if present for consistency
        if v.endswith('/'):
            return v[:-1]
        return v

# Admin version can optionally override status
class AdminTaskCreate(TaskCreate):
    status: Optional[str] = Field(None, description="Initial status of the task (admin only)")

# Response model for task details
class Task(TaskCreateBase):
    id: str
    assignee_id: str
    assigner_id: str
    status: str
    created_at: datetime
    updated_at: datetime
    completed_at: Optional[datetime] = None
    rejection_feedback: Optional[str] = None

    class Config:
        orm_mode = True

# Model for task status update
class TaskStatusUpdate(BaseModel):
    status: str = Field(..., description="New status of the task")
    rejection_feedback: Optional[str] = Field(None, description="Feedback for rejected tasks")
    
    @validator('status')
    def validate_status(cls, v):
        if v not in [status.value for status in TaskStatusEnum]:
            raise ValueError(f"Invalid status: {v}. Must be one of: {[status.value for status in TaskStatusEnum]}")
        return v 