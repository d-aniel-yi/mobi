from pydantic import BaseModel, Field
import uuid
from typing import Any, Dict, List

# --- Image Metadata Schemas ---

class ImageMetadataBase(BaseModel):
    """Base schema for image metadata."""
    key: str = Field(..., example="microscope_type")
    value: Any = Field(..., example="SEM")

class ImageMetadataCreate(ImageMetadataBase):
    """Schema for creating a new metadata entry."""
    image_id: str

class ImageMetadataInDB(ImageMetadataBase):
    """Schema for metadata as it is stored in the database."""
    id: str
    image_id: str

    class Config:
        from_attributes = True

class ImageMetadata(ImageMetadataInDB):
    """Schema for representing image metadata in API responses."""
    pass 