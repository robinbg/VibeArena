"""Redis client + an in-process Pub/Sub fallback used when Redis is offline.

The fallback keeps the demo runnable on a fresh laptop without docker compose,
while still exercising the same code paths (publish / subscribe).
"""
from __future__ import annotations

import asyncio
import logging
from typing import AsyncIterator, Optional

import redis.asyncio as aioredis

from .config import get_settings

logger = logging.getLogger(__name__)

_settings = get_settings()
_client: Optional[aioredis.Redis] = None
_redis_alive: bool = False
_main_loop: Optional[asyncio.AbstractEventLoop] = None


def set_main_loop(loop: asyncio.AbstractEventLoop) -> None:
    """Capture the main FastAPI event loop so worker threads can publish."""
    global _main_loop
    _main_loop = loop


# ---------------------------------------------------------------------------
# In-process broker fallback
# ---------------------------------------------------------------------------

class _LocalBroker:
    def __init__(self) -> None:
        self._channels: dict[str, set[asyncio.Queue[str]]] = {}
        self._lock = asyncio.Lock()

    async def publish(self, channel: str, message: str) -> int:
        async with self._lock:
            queues = list(self._channels.get(channel, ()))
        for q in queues:
            await q.put(message)
        return len(queues)

    async def subscribe(self, channel: str) -> AsyncIterator[str]:
        q: asyncio.Queue[str] = asyncio.Queue()
        async with self._lock:
            self._channels.setdefault(channel, set()).add(q)
        try:
            while True:
                yield await q.get()
        finally:
            async with self._lock:
                self._channels.get(channel, set()).discard(q)


_broker = _LocalBroker()


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

async def connect() -> None:
    """Try once at startup; if it fails, we silently use the local broker."""
    global _client, _redis_alive
    try:
        client = aioredis.from_url(
            _settings.redis_url,
            encoding="utf-8",
            decode_responses=True,
            socket_connect_timeout=0.5,
            socket_timeout=0.5,
        )
        await client.ping()
        _client = client
        _redis_alive = True
        logger.info("Redis connected at %s", _settings.redis_url)
    except Exception as exc:  # noqa: BLE001
        _client = None
        _redis_alive = False
        logger.warning("Redis unavailable (%s); using in-process pub/sub fallback.", exc)


async def disconnect() -> None:
    global _client, _redis_alive
    if _client is not None:
        try:
            await _client.aclose()
        except Exception:  # noqa: BLE001
            pass
    _client = None
    _redis_alive = False


def is_alive() -> bool:
    return _redis_alive


def get_client() -> Optional[aioredis.Redis]:
    """Return the live async Redis client, or None if we're in fallback mode.

    Useful for callers that want to run pipelines / sorted-set ops directly
    rather than going through the publish/subscribe wrappers above.
    """
    return _client if _redis_alive else None


async def publish(channel: str, message: str) -> int:
    if _client is not None:
        try:
            return int(await _client.publish(channel, message))
        except Exception as exc:  # noqa: BLE001
            logger.warning("Redis publish failed (%s); falling back.", exc)
    return await _broker.publish(channel, message)


def publish_threadsafe(channel: str, message: str) -> None:
    """Publish from any thread by hopping back onto the main event loop.

    Required because:
      * the in-process broker uses ``asyncio.Queue`` bound to the main loop,
      * Redis publish is async and needs *some* loop too.
    Silently no-ops if the main loop hasn't been registered yet.
    """
    loop = _main_loop
    if loop is None:
        logger.debug("publish_threadsafe called before main loop registered")
        return
    try:
        asyncio.run_coroutine_threadsafe(publish(channel, message), loop)
    except Exception as exc:  # noqa: BLE001
        logger.warning("publish_threadsafe failed: %s", exc)


async def subscribe(channel: str) -> AsyncIterator[str]:
    """Async iterator yielding messages on ``channel``."""
    if _client is not None:
        try:
            pubsub = _client.pubsub()
            await pubsub.subscribe(channel)
            try:
                async for raw in pubsub.listen():
                    if raw is None:
                        continue
                    if raw.get("type") != "message":
                        continue
                    data = raw.get("data")
                    if isinstance(data, bytes):
                        data = data.decode("utf-8", "replace")
                    if data is not None:
                        yield str(data)
            finally:
                try:
                    await pubsub.unsubscribe(channel)
                    await pubsub.aclose()
                except Exception:  # noqa: BLE001
                    pass
            return
        except Exception as exc:  # noqa: BLE001
            logger.warning("Redis subscribe failed (%s); falling back.", exc)
    async for msg in _broker.subscribe(channel):
        yield msg
