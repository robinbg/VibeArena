from __future__ import annotations

import re
from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field, model_validator

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _looks_like_email(s: str) -> bool:
    return bool(_EMAIL_RE.match(s or ""))


class RegisterRequest(BaseModel):
    """Frontend may send any subset; only password is strictly required.

    At least one of ``username`` or ``email`` must be present.
    """

    username: Optional[str] = Field(default=None, min_length=3, max_length=64)
    email: Optional[str] = Field(default=None, max_length=255)
    password: str = Field(min_length=4, max_length=128)
    display_name: Optional[str] = Field(default=None, max_length=128)

    @model_validator(mode="after")
    def _check_identifier(self):
        if self.email and not _looks_like_email(self.email):
            raise ValueError("Invalid email address")
        if not self.username and not self.email:
            raise ValueError("Either username or email is required")
        return self


class LoginRequest(BaseModel):
    """Accepts either ``identifier`` (username or email) or the explicit fields."""

    identifier: Optional[str] = None
    username: Optional[str] = None
    email: Optional[str] = None
    password: str

    @model_validator(mode="after")
    def _normalize(self):
        if not self.identifier:
            self.identifier = self.username or self.email
        if not self.identifier:
            raise ValueError("identifier (username or email) is required")
        return self


class UserPublic(BaseModel):
    id: int
    username: str
    email: Optional[str] = None
    role: str
    display_name: Optional[str] = None
    avatar_url: Optional[str] = None
    rating: int = 1200
    contests_participated: int = 0
    wins: int = 0
    created_at: Optional[datetime] = None


class UserProfile(UserPublic):
    remaining_tokens: int = 0
    active_contest_id: Optional[int] = None


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int  # seconds
    user: UserPublic
