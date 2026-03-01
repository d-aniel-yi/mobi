from pydantic import BaseModel, Field
from typing import Optional
from datetime import datetime
import uuid
from app.core.enums import UserRole

# Base schema for user properties
class UserBase(BaseModel):
    username: str = Field(..., example="johndoe")
    role: UserRole = Field(default=UserRole.OPERATOR, example=UserRole.OPERATOR)

# Schema for user creation (expects plain password)
class UserCreate(UserBase):
    password: str = Field(..., min_length=8, example="strongpassword123")

# Schema for reading user data (does not expose password hash)
class User(UserBase):
    id: uuid.UUID
    is_active: bool
    created_at: datetime

    class Config:
        from_attributes = True # Changed from orm_mode=True for compatibility 