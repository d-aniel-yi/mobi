from pydantic import BaseModel
from typing import Optional
from .user import User # Import the User schema

# Schema for the response when requesting a token
class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"

# NEW: Schema for login response including user details
class TokenWithUser(Token):
    user: User

# Schema for the data encoded within the JWT token
class TokenData(BaseModel):
    username: Optional[str] = None 