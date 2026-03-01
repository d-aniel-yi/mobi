from typing import List, Optional
from sqlalchemy.orm import Session
from sqlalchemy import desc
from app.db import models
from app.schemas.notification import NotificationCreate


def create_notification(db: Session, notification_in: NotificationCreate) -> models.Notification:
    db_obj = models.Notification(
        user_id=notification_in.user_id,
        message=notification_in.message,
        type=notification_in.type,
        severity=notification_in.severity,
        related_entity_id=notification_in.related_entity_id,
        related_entity_type=notification_in.related_entity_type,
        payload=notification_in.payload,
        is_read=False,
    )
    db.add(db_obj)
    db.commit()
    db.refresh(db_obj)
    return db_obj


def get_notifications_for_user(db: Session, user_id: str, skip: int = 0, limit: int = 50) -> List[models.Notification]:
    return (
        db.query(models.Notification)
        .filter(models.Notification.user_id == user_id)
        .order_by(desc(models.Notification.created_at))
        .offset(skip)
        .limit(limit)
        .all()
    )


def mark_notification_read(db: Session, notification_id: str, user_id: str) -> Optional[models.Notification]:
    notification = (
        db.query(models.Notification)
        .filter(models.Notification.id == notification_id, models.Notification.user_id == user_id)
        .first()
    )
    if notification:
        notification.is_read = True
        db.commit()
        db.refresh(notification)
    return notification


def mark_all_notifications_read(db: Session, user_id: str) -> int:
    """Returns number of rows updated"""
    updated = (
        db.query(models.Notification)
        .filter(models.Notification.user_id == user_id, models.Notification.is_read == False)
        .update({models.Notification.is_read: True})
    )
    db.commit()
    return updated 