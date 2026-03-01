import uuid
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.schemas import user as user_schema
from app.crud import crud_user
from app.db import models # Although not directly used, good practice for potential future use
from app.core.security import get_current_admin_user # Import the admin dependency
from app.core.enums import UserRole # Import UserRole for update endpoint

router = APIRouter()

@router.post("/", response_model=user_schema.User, status_code=status.HTTP_201_CREATED, summary="Register a new user")
def register_user(
    *,
    db: Session = Depends(get_db),
    user_in: user_schema.UserCreate
):
    """
    Create a new user account.

    - **username**: Required. Must be unique.
    - **password**: Required. Minimum length of 8 characters.
    - **role**: Optional. Defaults to 'operator'. Allowed values: 'admin', 'engineer', 'operator'.
    """
    existing_user = crud_user.get_user_by_username(db, username=user_in.username)
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A user with this username already exists.",
        )

    # Ensure the role provided is valid, if provided (schema validation handles this too)
    # Role defaults to OPERATOR in the schema if not provided
    user = crud_user.create_user(db=db, user=user_in)
    return user

# NEW: Endpoint to list users (Admin only)
@router.get("/", response_model=List[user_schema.User], dependencies=[Depends(get_current_admin_user)], summary="List all users (Admin Only)")
def read_users(
    db: Session = Depends(get_db),
    skip: int = 0,
    limit: int = 100
):
    """
    Retrieve a list of all registered users. Requires admin privileges.
    """
    users = crud_user.get_users(db, skip=skip, limit=limit)
    return users

# NEW: Schema for updating user role
class UserRoleUpdate(user_schema.BaseModel):
    role: UserRole

# NEW: Endpoint to update user role (Admin only)
@router.put("/{user_id}/role", response_model=user_schema.User, dependencies=[Depends(get_current_admin_user)], summary="Update user role (Admin Only)")
def update_user_role_endpoint(
    user_id: uuid.UUID,
    role_update: UserRoleUpdate,
    db: Session = Depends(get_db)
):
    """
    Update the role of a specific user. Requires admin privileges.
    """
    db_user = crud_user.get_user(db, user_id=user_id)
    if db_user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    updated_user = crud_user.update_user_role(db=db, user_id=user_id, new_role=role_update.role)
    if updated_user is None: # Should not happen if user was found initially, but good practice
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found after update attempt")
    return updated_user

# NEW: Endpoint to delete a user (Admin only)
@router.delete("/{user_id}", response_model=user_schema.User, dependencies=[Depends(get_current_admin_user)], summary="Delete a user (Admin Only)")
def delete_user_endpoint(
    user_id: uuid.UUID,
    db: Session = Depends(get_db)
):
    """
    Delete a specific user by ID. Requires admin privileges.
    """
    db_user = crud_user.get_user(db, user_id=user_id)
    if db_user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    deleted_user = crud_user.delete_user(db=db, user_id=user_id)
    if deleted_user is None: # Should not happen if user was found initially
        raise HTTPException(status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Could not delete user")

    return deleted_user # Return the deleted user data 