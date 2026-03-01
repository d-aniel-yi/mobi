from typing import Optional
import uuid
from pydantic import BaseModel, Field

# Shared properties
class LabelClassBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    color: str = Field(..., pattern=r"^#[0-9a-fA-F]{6}$") # Simple hex color validation

# Properties to receive on item creation
class LabelClassCreate(LabelClassBase):
    pass

# Properties to receive on item update
class LabelClassUpdate(LabelClassBase):
    pass

# Properties shared by models stored in DB
class LabelClassInDBBase(LabelClassBase):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    user_id: str = Field(default_factory=lambda: str(uuid.uuid4()))

    class Config:
        from_attributes = True

# Properties to return to client
class LabelClass(LabelClassInDBBase):
    pass

# Properties stored in DB
class LabelClassInDB(LabelClassInDBBase):
    pass
