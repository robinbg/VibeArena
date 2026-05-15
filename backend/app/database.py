"""Database engine + session helpers (SQLModel + SQLite)."""
from __future__ import annotations

from contextlib import contextmanager
from typing import Iterator

from sqlalchemy.engine import Engine
from sqlalchemy import event
from sqlmodel import Session, SQLModel, create_engine

from .config import get_settings

_settings = get_settings()

# SQLite: allow access from multiple threads (FastAPI runs in a threadpool).
connect_args = (
    {"check_same_thread": False} if _settings.database_url.startswith("sqlite") else {}
)

engine = create_engine(
    _settings.database_url,
    echo=False,
    connect_args=connect_args,
    pool_pre_ping=True,
)


@event.listens_for(Engine, "connect")
def _enable_sqlite_pragmas(dbapi_connection, connection_record):
    """Turn on FK enforcement + WAL for sqlite (better concurrency)."""
    if "sqlite" not in str(engine.url):
        return
    cur = dbapi_connection.cursor()
    cur.execute("PRAGMA foreign_keys=ON")
    cur.execute("PRAGMA journal_mode=WAL")
    cur.close()


def init_db() -> None:
    """Create tables. Imports models so SQLModel.metadata is populated."""
    # noqa: F401 -- import side effects register tables
    from .models import contest, problem, registration, submission, token_log, user  # type: ignore

    SQLModel.metadata.create_all(engine)


def get_session() -> Iterator[Session]:
    """FastAPI dependency."""
    with Session(engine) as session:
        yield session


@contextmanager
def session_scope() -> Iterator[Session]:
    """Use outside of FastAPI request scope (e.g. workers, scripts)."""
    with Session(engine) as session:
        yield session
