from fastapi import APIRouter, Depends, HTTPException, status, Query, Path
from typing import List
from sqlalchemy.orm import Session

from app.db.database import get_db
from app.services.auth import get_current_active_user
from app.db import models
from app.schemas.notification import Notification
from app import schemas
from app.crud import crud_notification

router = APIRouter()

@router.get("/", response_model=List[Notification])
async def list_notifications(
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_active_user),
):
    """Fetch notifications for the authenticated user (paginated)."""
    return crud_notification.get_notifications_for_user(db, current_user.id, skip=skip, limit=limit)


@router.post("/{notification_id}/read", response_model=Notification)
async def mark_notification_read(
    notification_id: str = Path(..., description="ID of the notification to mark as read"),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_active_user),
):
    notification = crud_notification.mark_notification_read(db, notification_id, current_user.id)
    if not notification:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")
    return notification


@router.post("/read-all", response_model=int)
async def mark_all_read(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_active_user),
):
    """Mark all notifications for the user as read. Returns count of updated rows."""
    updated = crud_notification.mark_all_notifications_read(db, current_user.id)
    return updated 