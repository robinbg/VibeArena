from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlmodel import Field, SQLModel


class Contest(SQLModel, table=True):
    __tablename__ = "contests"

    id: Optional[int] = Field(default=None, primary_key=True)
    title: str = Field(max_length=255)
    description: str = Field(default="", max_length=8000)
    start_time: datetime
    end_time: datetime
    # upcoming | active | ended (informational; perpetual demos stay "active")
    status: str = Field(default="upcoming", max_length=16)
    # traditional | vibe | hybrid (matches the frontend's competition modes)
    mode: str = Field(default="traditional", max_length=16)
    # When true, status never auto-flips to "ended" — used for demo contests
    # that should stay open indefinitely.
    is_perpetual: bool = Field(default=False)
    # Tokens auto-issued on registration (the contest's "AI budget cap").
    token_grant: int = Field(default=50_000)
    # Optional bilingual overrides — JSON of shape:
    #   {"en": {"title": "...", "description": "..."},
    #    "zh": {"title": "...", "description": "..."}}
    # The frontend picks per-locale; the canonical `title`/`description`
    # columns above are the fallback when a locale is missing.
    i18n_json: str = Field(default="{}", max_length=20_000)
    created_at: datetime = Field(default_factory=datetime.utcnow, nullable=False)
