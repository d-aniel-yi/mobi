from pydantic import BaseModel
from typing import List, Optional
import uuid
from datetime import datetime

from app.core.enums import MeasurementTypeEnum # Assuming tool types align with this

# --- MSOP Step Schemas ---

class MSOPStepBase(BaseModel):
    sequence_order: int
    measurement_tool_type: str # Could use MeasurementTypeEnum if desired
    custom_label: Optional[str] = None
    example_visual_aid_path: Optional[str] = None
    instructions: Optional[str] = None

class MSOPStepCreate(MSOPStepBase):
    pass

class MSOPStepUpdate(MSOPStepBase):
    sequence_order: Optional[int] = None # Allow partial updates
    measurement_tool_type: Optional[str] = None

class MSOPStepInDBBase(MSOPStepBase):
    id: str # Changed from uuid.UUID to str
    msop_id: str # Changed from uuid.UUID to str

    class Config:
        orm_mode = True # Use from_attributes=True for Pydantic V2
        # from_attributes = True # For Pydantic V2

# Schema for returning a step
class MSOPStep(MSOPStepInDBBase):
    pass


# --- MSOP Schemas ---

class MSOPBase(BaseModel):
    name: str
    target_image_description: Optional[str] = None

class MSOPCreate(MSOPBase):
    steps: Optional[List[MSOPStepCreate]] = [] # Allow creating steps along with MSOP

class MSOPUpdate(MSOPBase):
    name: Optional[str] = None # Allow partial updates
    target_image_description: Optional[str] = None
    # Potentially add ability to update steps here too, but keep it simple for now

class MSOPInDBBase(MSOPBase):
    id: str # Changed from uuid.UUID to str
    owner_id: str # Changed from uuid.UUID to str
    created_at: datetime
    updated_at: datetime
    steps: List[MSOPStep] = [] # Include steps when reading from DB

    class Config:
        orm_mode = True # Use from_attributes=True for Pydantic V2
        # from_attributes = True # For Pydantic V2

# Schema for returning an MSOP to the client
class MSOP(MSOPInDBBase):
    pass

# Schema for listing MSOPs (might not need full detail)
class MSOPListItem(MSOPBase):
    id: str # Changed from uuid.UUID to str
    owner_id: str # Changed from uuid.UUID to str
    created_at: datetime
    updated_at: datetime
    step_count: int # Add count instead of full steps for list view
    owner_username: str # Add owner username

    class Config:
        orm_mode = True # Use from_attributes=True for Pydantic V2
        # from_attributes = True # For Pydantic V2 