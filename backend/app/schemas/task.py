from typing import List, Optional, Any, Dict
from pydantic import BaseModel

class TaskCreate(BaseModel):
    """Schema for requesting task creation."""
    task_type: str  # e.g., 'threshold', 'adjust', 'scale'
    image_ids: List[str] # List of image IDs
    params: Optional[Dict[str, Any]] = None # Parameters for the specific task type

class TaskCreatedResponse(BaseModel):
    """Schema for the response after task creation."""
    task_id: str
    status: str = "PENDING"

class TaskStatusResponse(BaseModel):
    """Schema for the task status response."""
    task_id: str
    status: str # PENDING, STARTED, SUCCESS, FAILURE, PROGRESS, REVOKED
    progress: Optional[Dict[str, Any]] = None # e.g., {'current': 10, 'total': 100, 'progress': 10}
    result: Optional[Any] = None # Result of the task if SUCCESS
    error: Optional[Dict[str, Any]] = None # Error details if FAILURE 