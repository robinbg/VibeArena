"""Auth: register, login (JSON + OAuth2 form), profile."""
from __future__ import annotations

import re
from typing import Annotated, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlmodel import Session, select

from ..config import get_settings
from ..deps import CurrentUser, SessionDep
from ..models.registration import ContestRegistration
from ..models.user import User
from ..schemas.auth import (
    LoginRequest,
    RegisterRequest,
    TokenResponse,
    UserProfile,
    UserPublic,
)
from ..security import create_access_token, hash_password, verify_password

router = APIRouter(prefix="/api/v1", tags=["auth"])
_settings = get_settings()

_USERNAME_RE = re.compile(r"^[A-Za-z0-9_.-]{3,64}$")


def _to_public(user: User) -> UserPublic:
    return UserPublic(
        id=user.id or 0,
        username=user.username,
        email=user.email,
        role=user.role,
        display_name=user.display_name,
        avatar_url=user.avatar_url,
        rating=user.rating,
        contests_participated=user.contests_participated,
        wins=user.wins,
        created_at=user.created_at,
    )


def _make_token_response(user: User) -> TokenResponse:
    token = create_access_token(
        user.id or 0, extra={"username": user.username, "role": user.role}
    )
    return TokenResponse(
        access_token=token,
        expires_in=_settings.jwt_expire_minutes * 60,
        user=_to_public(user),
    )


def _looks_like_email(s: str) -> bool:
    return "@" in s and "." in s.split("@", 1)[-1]


def _username_from_email(email: str) -> str:
    base = email.split("@", 1)[0].lower()
    base = re.sub(r"[^A-Za-z0-9_.-]", "", base) or "player"
    return base[:64]


def _find_user_by_identifier(session: Session, identifier: str) -> Optional[User]:
    """Match against username (exact) or email (case-insensitive)."""
    if not identifier:
        return None
    if _looks_like_email(identifier):
        return session.exec(
            select(User).where(User.email == identifier.lower())
        ).first()
    return session.exec(select(User).where(User.username == identifier)).first()


def _ensure_unique(session: Session, *, username: str, email: Optional[str]) -> None:
    dup = session.exec(select(User).where(User.username == username)).first()
    if dup is not None:
        raise HTTPException(status_code=409, detail="Username already taken")
    if email:
        dup = session.exec(select(User).where(User.email == email.lower())).first()
        if dup is not None:
            raise HTTPException(status_code=409, detail="Email already registered")


@router.post("/auth/register", response_model=TokenResponse, status_code=201)
def register(payload: RegisterRequest, session: SessionDep) -> TokenResponse:
    # Resolve a final username: either provided, or derived from email.
    username = (payload.username or "").strip()
    email = (payload.email or "").strip().lower() or None

    if not username and email:
        username = _username_from_email(email)
        # If derived username collides, append a numeric suffix.
        suffix = 0
        base = username
        while session.exec(select(User).where(User.username == username)).first():
            suffix += 1
            username = f"{base}{suffix}"
            if suffix > 99:
                raise HTTPException(409, "Could not derive a unique username")

    if not _USERNAME_RE.match(username):
        raise HTTPException(
            status_code=400,
            detail="Username must be 3-64 chars, letters/digits/._- only",
        )

    _ensure_unique(session, username=username, email=email)

    user = User(
        username=username,
        email=email,
        password_hash=hash_password(payload.password),
        display_name=payload.display_name or username,
        role="player",
    )
    session.add(user)
    session.commit()
    session.refresh(user)
    return _make_token_response(user)


@router.post("/auth/login", response_model=TokenResponse)
def login(payload: LoginRequest, session: SessionDep) -> TokenResponse:
    user = _find_user_by_identifier(session, payload.identifier or "")
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    return _make_token_response(user)


@router.post("/auth/token", response_model=TokenResponse, include_in_schema=False)
def login_oauth_form(
    form_data: Annotated[OAuth2PasswordRequestForm, Depends()],
    session: SessionDep,
) -> TokenResponse:
    """OAuth2 password-flow form for the Swagger ``Authorize`` button.

    The ``username`` field accepts either a real username or an email.
    """
    user = _find_user_by_identifier(session, form_data.username)
    if user is None or not verify_password(form_data.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Bad credentials")
    return _make_token_response(user)


@router.get("/auth/check-username")
def check_username(username: str, session: SessionDep) -> dict:
    """Quick availability check used by the frontend register form."""
    if not _USERNAME_RE.match(username):
        return {"available": False, "reason": "invalid"}
    taken = session.exec(select(User).where(User.username == username)).first() is not None
    return {"available": not taken}


@router.get("/auth/check-email")
def check_email(email: str, session: SessionDep) -> dict:
    if "@" not in email:
        return {"available": False, "reason": "invalid"}
    taken = session.exec(select(User).where(User.email == email.lower())).first() is not None
    return {"available": not taken}


@router.get("/user/profile", response_model=UserProfile)
def profile(user: CurrentUser, session: SessionDep) -> UserProfile:
    """Return profile + most-recently-registered contest's wallet."""
    reg = session.exec(
        select(ContestRegistration)
        .where(ContestRegistration.user_id == user.id)
        .order_by(ContestRegistration.created_at.desc())
    ).first()
    base = _to_public(user)
    return UserProfile(
        **base.model_dump(),
        remaining_tokens=reg.remaining_tokens if reg else 0,
        active_contest_id=reg.contest_id if reg else None,
    )


@router.post("/auth/logout")
def logout(user: CurrentUser) -> dict:
    """Stateless JWT — frontend simply discards the token. Endpoint exists for
    symmetry and so the client can confirm the token was at least valid."""
    return {"ok": True, "user_id": user.id}
