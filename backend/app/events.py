"""WebSocket fan-out to every open dashboard."""
from __future__ import annotations

import json
import time

from fastapi import WebSocket


class Hub:
    def __init__(self) -> None:
        self.clients: set[WebSocket] = set()

    async def add(self, ws: WebSocket) -> None:
        await ws.accept()
        self.clients.add(ws)

    def remove(self, ws: WebSocket) -> None:
        self.clients.discard(ws)

    async def send(self, ws: WebSocket, type_: str, data) -> None:
        await ws.send_text(json.dumps({"type": type_, "data": data, "ts": time.time()}, default=str, ensure_ascii=False))

    async def broadcast(self, type_: str, data) -> None:
        message = json.dumps({"type": type_, "data": data, "ts": time.time()}, default=str, ensure_ascii=False)
        dead = []
        for ws in list(self.clients):
            try:
                await ws.send_text(message)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.clients.discard(ws)


hub = Hub()
