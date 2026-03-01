from sqlalchemy.orm import Session
from fastapi import Depends
from app.db.database import get_db
from app.schemas.notification import NotificationCreate, Notification
from app.crud import crud_notification
from app.core.connection_manager import manager

class NotificationService:
    def __init__(self, db: Session):
        self.db = db

    async def create_and_dispatch(self, notif: NotificationCreate) -> Notification:
        db_obj = crud_notification.create_notification(self.db, notif)
        await manager.send_personal(notif.user_id, {
            'id': db_obj.id,
            'message': db_obj.message,
            'severity': db_obj.severity,
            'type': db_obj.type,
            'created_at': db_obj.created_at.isoformat(),
        })
        return db_obj 