from pydantic import BaseModel, Field
from typing import Optional, Any, Dict
import datetime
from app.core.enums import NotificationSeverityEnum, NotificationTypeEnum

class NotificationBase(BaseModel):
    message: str = Field(..., description="Human-readable message.")
    type: NotificationTypeEnum = Field(..., description="Machine type of the notification.")
    severity: NotificationSeverityEnum = Field(NotificationSeverityEnum.INFO, description="UI severity level.")
    related_entity_id: Optional[str] = Field(None, description="Optional related entity ID (e.g., image ID).")
    related_entity_type: Optional[str] = Field(None, description="Type of the related entity.")
    payload: Optional[Dict[str, Any]] = Field(None, description="Arbitrary structured payload.")

class NotificationCreate(NotificationBase):
    user_id: str

class Notification(NotificationBase):
    id: str
    is_read: bool = False
    created_at: datetime.datetime

    class Config:
        orm_mode = True 