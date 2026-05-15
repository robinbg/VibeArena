"""Per-user "scratch run" sandbox endpoint for the IDE agent.

This is *not* the judge — it does **not** read hidden test cases, it does
**not** mutate scores, and it does **not** persist anything. It's a single
short-lived docker exec so the contestant (or the agent on their behalf)
can sanity-check a piece of code with their own stdin.

Anti-cheat & abuse mitigations:
  * Caller must be authenticated and registered for ``contest_id``.
  * Per-(user, contest) sliding-window rate limit (default 60 runs / hour,
    persisted in Redis when available, in-process otherwise).
  * Stdin is capped (default 16 KiB) and walltime is bounded by Docker.
  * Output is truncated to 8 KiB so a malicious model can't drown the chat
    UI with 50 MB of output.
"""
from __future__ import annotations

import logging
import time
from collections import deque
from threading import Lock
from typing import Deque, Dict, Tuple

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from sqlmodel import select

from .. import redis_client
from ..deps import CurrentUser, SessionDep
from ..models.contest import Contest
from ..models.registration import ContestRegistration
from ..services import sandbox

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1", tags=["sandbox"])


# ---------------------------------------------------------------------------
# Tunables
# ---------------------------------------------------------------------------

MAX_STDIN_BYTES = 16 * 1024
MAX_OUTPUT_BYTES = 8 * 1024
RATE_LIMIT_WINDOW_SECONDS = 3600
RATE_LIMIT_MAX_CALLS = 60
DEFAULT_TIMEOUT_SECONDS = 5
MAX_TIMEOUT_SECONDS = 10


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------

class SandboxRunRequest(BaseModel):
    contest_id: int
    language: str = Field(default="python", max_length=24)
    code: str = Field(..., max_length=200_000)
    stdin: str = Field(default="", max_length=MAX_STDIN_BYTES)
    timeout_seconds: int = Field(default=DEFAULT_TIMEOUT_SECONDS, ge=1, le=MAX_TIMEOUT_SECONDS)


class SandboxRunResponse(BaseModel):
    status: str  # OK | TLE | RTE | CE
    time_ms: int
    stdout: str
    stderr: str
    truncated: bool
    rate_remaining: int


class SandboxLanguagesResponse(BaseModel):
    """Judge language catalog and optional docker image probe results."""

    languages: list[str]
    aliases: dict[str, str]
    available: dict[str, bool] | None = None


# ---------------------------------------------------------------------------
# Rate limiter — Redis when available, in-process fallback otherwise.
# ---------------------------------------------------------------------------

_local_buckets: Dict[Tuple[int, int], Deque[float]] = {}
_local_lock = Lock()


def _bucket_key(user_id: int, contest_id: int) -> str:
    return f"sandbox:run:{user_id}:{contest_id}"


async def _consume_quota(user_id: int, contest_id: int) -> Tuple[bool, int]:
    """Return ``(allowed, remaining)`` after attempting to consume one slot.

    Uses a Redis sorted-set sliding window when Redis is up; falls back to
    a process-local deque so dev runs without Redis still work.
    """
    now = time.time()
    cutoff = now - RATE_LIMIT_WINDOW_SECONDS

    if redis_client.is_alive():
        client = redis_client.get_client()
        if client is not None:
            key = _bucket_key(user_id, contest_id)
            try:
                pipe = client.pipeline()
                pipe.zremrangebyscore(key, 0, cutoff)
                pipe.zadd(key, {f"{now}:{int(now * 1000) % 1_000_000}": now})
                pipe.zcard(key)
                pipe.expire(key, RATE_LIMIT_WINDOW_SECONDS + 60)
                _, _, used, _ = await pipe.execute()
                used = int(used)
                if used > RATE_LIMIT_MAX_CALLS:
                    return False, 0
                return True, max(0, RATE_LIMIT_MAX_CALLS - used)
            except Exception as exc:  # noqa: BLE001
                logger.warning("Redis rate-limit failed (%s); falling back.", exc)

    with _local_lock:
        bucket = _local_buckets.setdefault((user_id, contest_id), deque())
        while bucket and bucket[0] < cutoff:
            bucket.popleft()
        if len(bucket) >= RATE_LIMIT_MAX_CALLS:
            return False, 0
        bucket.append(now)
        return True, max(0, RATE_LIMIT_MAX_CALLS - len(bucket))


def _truncate(s: str, n: int = MAX_OUTPUT_BYTES) -> Tuple[str, bool]:
    if len(s) <= n:
        return s, False
    return s[:n] + f"\n…[truncated {len(s) - n} bytes]", True


# ---------------------------------------------------------------------------
# Endpoint
# ---------------------------------------------------------------------------

@router.get("/sandbox/languages", response_model=SandboxLanguagesResponse)
async def sandbox_languages() -> SandboxLanguagesResponse:
    """Catalogued judge languages plus optional live availability from the image."""
    avail = sandbox.probe_image_tool_availability()
    return SandboxLanguagesResponse(
        languages=sandbox.supported_languages(),
        aliases=sandbox.language_aliases(),
        available=avail,
    )


@router.post("/sandbox/run", response_model=SandboxRunResponse)
async def sandbox_run(
    payload: SandboxRunRequest,
    user: CurrentUser,
    session: SessionDep,
) -> SandboxRunResponse:
    """Run a small piece of code with user-supplied stdin under the sandbox."""
    contest = session.get(Contest, payload.contest_id)
    if contest is None:
        raise HTTPException(404, "Contest not found")

    reg = session.exec(
        select(ContestRegistration).where(
            ContestRegistration.user_id == user.id,
            ContestRegistration.contest_id == payload.contest_id,
        )
    ).first()
    if reg is None:
        raise HTTPException(403, "Not registered for this contest")

    allowed, remaining = await _consume_quota(int(user.id or 0), payload.contest_id)
    if not allowed:
        raise HTTPException(
            429,
            f"Sandbox run rate limit exceeded ({RATE_LIMIT_MAX_CALLS}/hour). Try again later.",
        )

    if payload.language.lower() not in sandbox.language_aliases():
        raise HTTPException(400, f"Unsupported language: {payload.language}")

    res = sandbox.run_program(
        code=payload.code,
        language=payload.language,
        stdin=payload.stdin,
        timeout_seconds=payload.timeout_seconds,
    )

    stdout, stdout_trunc = _truncate(res.stdout)
    stderr, stderr_trunc = _truncate(res.stderr)
    return SandboxRunResponse(
        status=res.status,
        time_ms=res.time_ms,
        stdout=stdout,
        stderr=stderr,
        truncated=stdout_trunc or stderr_trunc,
        rate_remaining=remaining,
    )
