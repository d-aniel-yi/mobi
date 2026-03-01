from pydantic import BaseModel, Field, validator
from typing import Optional

class ShareFolderRequest(BaseModel):
    folder_path: str = Field(..., description="Relative path of the folder to share.")
    grantee_user_id: str = Field(..., description="ID of the user to grant access to.")
    
    @validator('folder_path')
    def validate_folder_path(cls, v):
        # Remove trailing slash if present for consistency
        if v.endswith('/') and v != '/': # Avoid changing root path '/' if used
            return v[:-1]
        # Ensure root path is represented consistently, e.g., empty string
        if v == '/':
             return ""
        return v

class ShareResponse(BaseModel):
    detail: str
    shares_created: Optional[int] = None
    shares_removed: Optional[int] = None 