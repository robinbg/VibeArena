from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlmodel import Field, SQLModel


class User(SQLModel, table=True):
    __tablename__ = "users"

    id: Optional[int] = Field(default=None, primary_key=True)
    username: str = Field(index=True, unique=True, max_length=64)
    email: Optional[str] = Field(
        default=None, index=True, unique=True, max_length=255
    )
    password_hash: str = Field(max_length=255)
    role: str = Field(default="player", max_length=16)  # "admin" | "player"
    display_name: Optional[str] = Field(default=None, max_length=128)
    avatar_url: Optional[str] = Field(default=None, max_length=512)
    rating: int = Field(default=1200)
    contests_participated: int = Field(default=0)
    wins: int = Field(default=0)
    created_at: datetime = Field(default_factory=datetime.utcnow, nullable=False)
