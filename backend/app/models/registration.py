from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlmodel import Field, SQLModel, UniqueConstraint


class ContestRegistration(SQLModel, table=True):
    """A player's per-contest token wallet + score."""

    __tablename__ = "contest_registrations"
    __table_args__ = (
        UniqueConstraint("user_id", "contest_id", name="uq_user_contest"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="users.id", index=True)
    contest_id: int = Field(foreign_key="contests.id", index=True)
    remaining_tokens: int = Field(default=0)
    score: int = Field(default=0)
    problems_solved: int = Field(default=0)
    last_submission_at: Optional[datetime] = None
    created_at: datetime = Field(default_factory=datetime.utcnow, nullable=False)
