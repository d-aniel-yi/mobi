from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Depends, Query
from app.core.connection_manager import manager
from app.services.auth import get_current_user_from_ws
from app.db import models

router = APIRouter()

@router.websocket("/ws/notifications")
async def websocket_notifications(
    websocket: WebSocket,
    token: str = Query(..., description="JWT token for auth")
):
    user: models.User = await get_current_user_from_ws(websocket, token)
    await manager.connect(user.id, websocket)
    try:
        while True:
            # Keep connection alive; client can send pings
            await websocket.receive_text()
    except WebSocketDisconnect:
        await manager.disconnect(user.id, websocket) 