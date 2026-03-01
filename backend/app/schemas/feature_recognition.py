import uuid
from typing import Optional

from pydantic import BaseModel, Field

class TemplateMatchParams(BaseModel):
    template_id: uuid.UUID
    matching_threshold: Optional[float] = Field(default=0.8, ge=0.0, le=1.0)
    create_segmentations: Optional[bool] = Field(default=False)
    create_rectangles: Optional[bool] = Field(default=True)  # Keep backward compatibility

class RecognizeWithTemplateTaskRequest(BaseModel):
    target_image_id: Optional[uuid.UUID] = None
    target_folder_path: Optional[str] = None
    template_match_params: TemplateMatchParams

    # Ensure that either target_image_id or target_folder_path is provided, but not both.
    # This can be handled with a model validator if more complex validation is needed,
    # or in the API endpoint logic.
    # For now, schemas define the structure, validation can be layered. 


# Schemas for Batch Folder Template Matching API Endpoint
class BatchFolderTemplateMatchParams(BaseModel):
    template_id: uuid.UUID
    matching_threshold: Optional[float] = Field(default=0.8, ge=0.0, le=1.0)
    create_segmentations: Optional[bool] = Field(default=True, description="Enable SAM-based polygon segmentation for matches.")
    create_rectangles: Optional[bool] = Field(default=True, description="Enable rectangle measurement creation for matches.")

class BatchFolderTemplateMatchRequest(BaseModel):
    target_folder_path: str = Field(..., description="Path to the folder containing images to process relative to user's root.")
    template_match_params: BatchFolderTemplateMatchParams 