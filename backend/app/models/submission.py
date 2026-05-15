from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlmodel import Field, SQLModel


class Submission(SQLModel, table=True):
    __tablename__ = "submissions"

    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="users.id", index=True)
    contest_id: int = Field(foreign_key="contests.id", index=True)
    problem_id: int = Field(foreign_key="problems.id", index=True)

    language: str = Field(default="python", max_length=32)
    # Single-file body (stdin_stdout problems). Empty when files_json is used.
    code: str = Field(default="", max_length=200_000)
    # Multi-file body (tcp_service): JSON dict {filename: content}.
    files_json: str = Field(default="{}", max_length=4_000_000)

    # AC | WA | TLE | RTE | CE | Pending | Running
    status: str = Field(default="Pending", max_length=16)
    score: int = Field(default=0)
    test_cases_passed: int = Field(default=0)
    test_cases_total: int = Field(default=0)
    time_ms: Optional[int] = None
    memory_kb: Optional[int] = None
    error_message: Optional[str] = Field(default=None, max_length=4000)
    # Free-form metrics blob — used by the service judge to record QPS, P99,
    # build duration, etc. JSON-encoded.
    metrics_json: str = Field(default="{}", max_length=8000)

    submitted_at: datetime = Field(default_factory=datetime.utcnow, nullable=False)
    judged_at: Optional[datetime] = None
