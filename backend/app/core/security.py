from datetime import datetime, timedelta, timezone
from typing import Optional

from jose import JWTError, jwt
from passlib.context import CryptContext
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.db import models
from app.crud import crud_user
from app.core.enums import UserRole
from app.core.config import get_settings

# Password Hashing Configuration
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

# JWT Configuration
ALGORITHM = "HS256"

# OAuth2 token URL (must match the login endpoint in the auth router)
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/token")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verifies a plain password against a hashed password."""
    return pwd_context.verify(plain_password, hashed_password)


def get_password_hash(password: str) -> str:
    """Hashes a plain password using the configured context."""
    return pwd_context.hash(password)


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    """Creates a JWT access token."""
    settings = get_settings()
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.now(timezone.utc) + expires_delta
    else:
        expire = datetime.now(timezone.utc) + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, settings.SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt


def decode_access_token(token: str) -> Optional[dict]:
    """Decodes a JWT access token and returns the payload."""
    settings = get_settings()
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[ALGORITHM])
        return payload
    except JWTError:
        return None


async def get_current_user(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)):
    """
    Get the current user from the database based on the JWT token.
    
    Args:
        token: The JWT token extracted from the Authorization header
        db: Database session
        
    Returns:
        The user model if the token is valid, or raises an HTTPException otherwise
    """
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    
    # Decode the token
    payload = decode_access_token(token)
    if payload is None:
        raise credentials_exception
    
    # Extract username from token (assuming 'sub' contains the username)
    username = payload.get("sub") # Renamed variable for clarity
    if username is None:
        raise credentials_exception
    
    # Get user from database using the username
    user = crud_user.get_user_by_username(db, username=username) # <-- Use get_user_by_username
    if user is None:
        # If user not found by username, raise the same exception
        raise credentials_exception
    
    return user


async def get_current_active_user(current_user: models.User = Depends(get_current_user)):
    """
    Check if the current user is active.
    
    Args:
        current_user: The user model from get_current_user
        
    Returns:
        The user model if the user is active, or raises an HTTPException otherwise
    """
    if not current_user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Inactive user"
        )
    
    return current_user


async def get_current_admin_user(current_user: models.User = Depends(get_current_active_user)):
    """
    Check if the current user has the ADMIN role.

    Args:
        current_user: The user model from get_current_active_user

    Returns:
        The user model if the user is an admin, or raises an HTTPException otherwise
    """
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Requires admin privileges"
        )

    return current_user 