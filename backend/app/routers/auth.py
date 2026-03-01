from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session
from datetime import timedelta
import os
import logging
from cryptography.exceptions import InvalidSignature

from app.schemas import user as user_schema, token as token_schema
from app.services import auth as auth_service
from app.core import security
from app.db import models
from app.crud import crud_user
from app.db.database import get_db

router = APIRouter(
    tags=["Authentication"] # Tag for API documentation
)

@router.post("/token", response_model=token_schema.TokenWithUser)
def login_for_access_token(form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    """Provides an access token and user details for a valid username and password."""
    
    user = auth_service.authenticate_user(db, username=form_data.username, password=form_data.password)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    # Access token expiration can be configured in security.py
    access_token_expires = timedelta(minutes=security.ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = security.create_access_token(
        data={"sub": user.username}, expires_delta=access_token_expires
    )
    return {"access_token": access_token, "token_type": "bearer", "user": user}

@router.get("/users/me", response_model=user_schema.User)
def read_users_me(current_user: models.User = Depends(auth_service.get_current_active_user)):
    """Fetches the details of the currently authenticated user."""
    # The dependency already fetches and validates the user
    return current_user

@router.post("/users/", response_model=user_schema.User, status_code=status.HTTP_201_CREATED)
def create_test_user(user: user_schema.UserCreate, db: Session = Depends(auth_service.get_db)):
    """(Temporary) Creates a new user. Requires username and password."""
    db_user = crud_user.get_user_by_username(db, username=user.username)
    if db_user:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Username already registered")
    created_user = crud_user.create_user(db=db, user=user)
    return created_user 