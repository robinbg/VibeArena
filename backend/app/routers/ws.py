"""WebSocket endpoint that streams live leaderboard updates to clients."""
from __future__ import annotations

import asyncio
import json
import logging
from datetime import datetime

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlmodel import Session

from .. import redis_client
from ..database import engine
from ..models.contest import Contest
from ..services import leaderboard

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/ws", tags=["websocket"])


@router.websocket("/leaderboard/{contest_id}")
async def leaderboard_ws(websocket: WebSocket, contest_id: int):
    await websocket.accept()

    # Send a welcome snapshot so the UI never starts blank.
    try:
        with Session(engine) as session:
            if session.get(Contest, contest_id) is None:
                await websocket.send_json(
                    {"type": "error", "message": f"contest {contest_id} not found"}
                )
                await websocket.close(code=4404)
                return

            snapshot = leaderboard.build_snapshot(session, contest_id)
            await websocket.send_json(
                {
                    "type": "leaderboard.snapshot",
                    "data": json.loads(snapshot.model_dump_json()),
                    "redis": redis_client.is_alive(),
                    "ts": datetime.utcnow().isoformat() + "Z",
                }
            )
    except Exception as exc:  # noqa: BLE001
        logger.exception("snapshot send failed: %s", exc)
        try:
            await websocket.close(code=1011)
        except Exception:  # noqa: BLE001
            pass
        return

    channel = leaderboard.channel_for(contest_id)
    outbox: asyncio.Queue[dict] = asyncio.Queue(maxsize=64)

    async def producer_pubsub():
        async for raw in redis_client.subscribe(channel):
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                msg = {"type": "raw", "data": raw}
            await outbox.put(msg)

    async def producer_heartbeat():
        while True:
            await asyncio.sleep(20)
            await outbox.put({"type": "ping", "ts": datetime.utcnow().isoformat() + "Z"})

    async def producer_drain_inbound():
        # We don't expect inbound traffic; draining it lets us notice disconnects.
        while True:
            await websocket.receive_text()

    sender_task: asyncio.Task | None = None
    producers: list[asyncio.Task] = []
    try:
        async def sender():
            while True:
                msg = await outbox.get()
                await websocket.send_json(msg)

        sender_task = asyncio.create_task(sender())
        producers = [
            asyncio.create_task(producer_pubsub()),
            asyncio.create_task(producer_heartbeat()),
            asyncio.create_task(producer_drain_inbound()),
        ]

        # Block until any task ends (typically: client disconnect).
        done, _pending = await asyncio.wait(
            [sender_task, *producers],
            return_when=asyncio.FIRST_COMPLETED,
        )
        for t in done:
            exc = t.exception()
            if exc and not isinstance(exc, (WebSocketDisconnect, asyncio.CancelledError)):
                logger.warning("ws task ended with error: %s", exc)
    except WebSocketDisconnect:
        pass
    except Exception as exc:  # noqa: BLE001
        logger.warning("ws loop ended: %s", exc)
    finally:
        for t in [sender_task, *producers]:
            if t and not t.done():
                t.cancel()
        for t in [sender_task, *producers]:
            if not t:
                continue
            try:
                await t
            except (asyncio.CancelledError, Exception):  # noqa: BLE001
                pass
