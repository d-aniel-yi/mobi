import pytest
import asyncio
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.services.notification_service import NotificationService
from app.schemas.notification import NotificationCreate
from app.core.enums import NotificationSeverityEnum, NotificationTypeEnum

@pytest.mark.asyncio
async def test_websocket_receives_notification(client: TestClient, db: Session, test_user, test_user_token_headers):
    token = test_user_token_headers.get("Authorization").split(" ")[1]
    ws_url = f"/ws/notifications?token={token}"

    with client.websocket_connect(ws_url) as websocket:
        # initial ping to satisfy server loop
        websocket.send_text("ping")
        # create a notification
        service = NotificationService(db)
        notif_in = NotificationCreate(
            user_id=test_user.id,
            message="Test notification",
            type=NotificationTypeEnum.PROCESSING_COMPLETE,
            severity=NotificationSeverityEnum.INFO,
        )
        await service.create_and_dispatch(notif_in)

        # receive message
        data = websocket.receive_json()
        assert data["message"] == "Test notification"
        assert data["type"] == NotificationTypeEnum.PROCESSING_COMPLETE 