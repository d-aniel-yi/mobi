import uuid
from datetime import datetime
from typing import Optional

from pydantic import BaseModel

# Schema for creating an ImageTemplate
class TemplateCreate(BaseModel):
    name: str
    source_image_id: uuid.UUID
    template_roi_x: int
    template_roi_y: int
    template_roi_width: int
    template_roi_height: int
    description: Optional[str] = None

# Schema for reading/returning an ImageTemplate
class Template(TemplateCreate):
    id: uuid.UUID
    user_id: uuid.UUID
    created_at: datetime
    source_image_id: Optional[uuid.UUID] = None
    template_data_base64: Optional[str] = None

    class Config:
        from_attributes = True # Changed from orm_mode = True for Pydantic v2 