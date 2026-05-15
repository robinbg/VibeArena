"""Leaderboard snapshot + Redis pub/sub broadcasts."""
from __future__ import annotations

import json
from datetime import datetime
from typing import Optional

from sqlmodel import Session, select

from .. import redis_client
from ..models.registration import ContestRegistration
from ..models.user import User
from ..schemas.submission import LeaderboardEntry, LeaderboardSnapshot


def channel_for(contest_id: int) -> str:
    return f"leaderboard:{contest_id}"


def build_snapshot(session: Session, contest_id: int, limit: int = 100) -> LeaderboardSnapshot:
    # Pull registrations + usernames in one trip.
    stmt = (
        select(ContestRegistration, User)
        .join(User, User.id == ContestRegistration.user_id)
        .where(ContestRegistration.contest_id == contest_id)
        .order_by(
            ContestRegistration.score.desc(),
            ContestRegistration.problems_solved.desc(),
            ContestRegistration.last_submission_at.asc(),
        )
        .limit(limit)
    )
    rows = session.exec(stmt).all()

    entries: list[LeaderboardEntry] = []
    for rank, (reg, user) in enumerate(rows, start=1):
        entries.append(
            LeaderboardEntry(
                rank=rank,
                user_id=user.id or 0,
                username=user.username,
                score=reg.score,
                problems_solved=reg.problems_solved,
                remaining_tokens=reg.remaining_tokens,
                last_submission_at=reg.last_submission_at,
            )
        )

    return LeaderboardSnapshot(
        contest_id=contest_id,
        entries=entries,
        updated_at=datetime.utcnow(),
    )


def _payload(session: Session, contest_id: int, reason: Optional[str]) -> str:
    snap = build_snapshot(session, contest_id)
    return json.dumps(
        {
            "type": "leaderboard.update",
            "reason": reason,
            "data": json.loads(snap.model_dump_json()),
        }
    )


async def broadcast(session: Session, contest_id: int, *, reason: Optional[str] = None) -> None:
    """Build a fresh snapshot and push it onto the contest's pubsub channel."""
    await redis_client.publish(channel_for(contest_id), _payload(session, contest_id, reason))


def broadcast_threadsafe(session: Session, contest_id: int, *, reason: Optional[str] = None) -> None:
    """Same as :func:`broadcast` but safe to call from a worker thread."""
    redis_client.publish_threadsafe(
        channel_for(contest_id), _payload(session, contest_id, reason)
    )
