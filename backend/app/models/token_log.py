from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlmodel import Field, SQLModel


class TokenLog(SQLModel, table=True):
    """Audit trail of every AI gateway charge."""

    __tablename__ = "token_logs"

    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="users.id", index=True)
    contest_id: int = Field(foreign_key="contests.id", index=True)
    model: str = Field(max_length=64)
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0
    request_id: Optional[str] = Field(default=None, max_length=64)
    timestamp: datetime = Field(default_factory=datetime.utcnow, nullable=False)
