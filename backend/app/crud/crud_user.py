import uuid
from sqlalchemy.orm import Session
from typing import List, Optional

from app.db import models
from app.schemas import user as user_schema # Use alias to avoid name clash
from app.core.security import get_password_hash
from app.core.enums import UserRole


def get_user(db: Session, user_id: uuid.UUID) -> Optional[models.User]:
    """Fetches a user by their ID."""
    return db.query(models.User).filter(models.User.id == str(user_id)).first()


def get_user_by_username(db: Session, username: str) -> Optional[models.User]:
    """Fetches a user by their username."""
    return db.query(models.User).filter(models.User.username == username).first()

# NEW: Function to get multiple users (for admin view)
def get_users(db: Session, skip: int = 0, limit: int = 100) -> List[models.User]:
    """Fetches a list of users with pagination."""
    return db.query(models.User).offset(skip).limit(limit).all()


def create_user(db: Session, user: user_schema.UserCreate) -> models.User:
    """Creates a new user in the database with a hashed password and default role."""
    hashed_password = get_password_hash(user.password)
    db_user = models.User(
        username=user.username,
        hashed_password=hashed_password,
        role=user.role # Pass the role from the schema (defaults to OPERATOR)
        # id, is_active, created_at have defaults in the model
    )
    db.add(db_user)
    db.commit()
    db.refresh(db_user)
    return db_user

# NEW: Function to update user role
def update_user_role(db: Session, user_id: uuid.UUID, new_role: UserRole) -> Optional[models.User]:
    """Updates the role of a specific user."""
    db_user = get_user(db, user_id)
    if db_user:
        db_user.role = new_role
        db.commit()
        db.refresh(db_user)
    return db_user

# NEW: Function to delete a user
def delete_user(db: Session, user_id: uuid.UUID) -> Optional[models.User]:
    """Deletes a user by their ID."""
    db_user = get_user(db, user_id)
    if db_user:
        db.delete(db_user)
        db.commit()
    return db_user # Return the deleted user object or None if not found 