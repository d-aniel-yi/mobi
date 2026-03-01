from typing import Dict, List
from fastapi import WebSocket
import asyncio

class ConnectionManager:
    """Manages active WebSocket connections keyed by user ID."""

    def __init__(self):
        self._connections: Dict[str, List[WebSocket]] = {}
        self._lock = asyncio.Lock()

    async def connect(self, user_id: str, websocket: WebSocket):
        await websocket.accept()
        async with self._lock:
            self._connections.setdefault(user_id, []).append(websocket)

    async def disconnect(self, user_id: str, websocket: WebSocket):
        async with self._lock:
            conns = self._connections.get(user_id)
            if conns and websocket in conns:
                conns.remove(websocket)
            if conns == []:
                self._connections.pop(user_id, None)

    async def send_personal(self, user_id: str, data):
        async with self._lock:
            conns = self._connections.get(user_id, [])
        for ws in conns:
            try:
                await ws.send_json(data)
            except Exception:
                # Ignore send errors; connection will be cleaned on next message
                pass

manager = ConnectionManager() 