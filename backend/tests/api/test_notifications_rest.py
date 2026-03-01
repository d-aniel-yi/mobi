from fastapi.testclient import TestClient
from sqlalchemy.orm import Session
from app.schemas.notification import NotificationCreate
from app.core.enums import NotificationTypeEnum, NotificationSeverityEnum
from app.crud import crud_notification


def _create_sample_notifications(db: Session, user_id: str, count: int = 3):
    """Helper to seed sample notifications for a user."""
    notifs = []
    for i in range(count):
        notif_in = NotificationCreate(
            user_id=user_id,
            message=f"Notif {i}",
            type=NotificationTypeEnum.PROCESSING_COMPLETE,
            severity=NotificationSeverityEnum.INFO,
        )
        notifs.append(crud_notification.create_notification(db, notif_in))
    return notifs


def test_notifications_rest_flow(client: TestClient, db: Session, test_user, test_user_token_headers):
    # Seed DB
    created = _create_sample_notifications(db, test_user.id, count=3)

    # 1. List notifications
    r = client.get("/api/v1/notifications", headers=test_user_token_headers)
    assert r.status_code == 200
    data = r.json()
    assert len(data) == 3
    # Ensure ordering desc by created_at (first returned should be last created)
    assert data[0]["message"] == "Notif 2"

    # 2. Mark single notification as read
    notif_id = created[0].id
    r = client.post(f"/api/v1/notifications/{notif_id}/read", headers=test_user_token_headers)
    assert r.status_code == 200
    assert r.json()["is_read"] is True

    # 3. Mark all as read
    r = client.post("/api/v1/notifications/read-all", headers=test_user_token_headers)
    assert r.status_code == 200
    assert r.json() == 2  # remaining unread

    # 4. Verify all read
    r = client.get("/api/v1/notifications", headers=test_user_token_headers)
    assert all(n["is_read"] for n in r.json()) 