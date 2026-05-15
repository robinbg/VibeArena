from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlmodel import Field, SQLModel


class Problem(SQLModel, table=True):
    """A problem owned by a contest.

    Supports two evaluation flavours:
      * ``stdin_stdout`` (default) – ``test_cases_json`` is a JSON array of
        ``{"input": str, "expected": str}`` pairs compared by stripped
        line-by-line equality.
      * ``tcp_service`` – submission is a Dockerfile + sources; judge builds,
        runs, probes a long-lived TCP server and scores correctness +
        throughput + latency. ``judge_config_json`` carries the parameters.
    """

    __tablename__ = "problems"

    id: Optional[int] = Field(default=None, primary_key=True)
    contest_id: int = Field(foreign_key="contests.id", index=True)
    title: str = Field(max_length=255)
    description: str = Field(default="", max_length=20_000)
    difficulty: str = Field(default="easy", max_length=16)
    time_limit_ms: int = Field(default=2000)
    memory_limit_mb: int = Field(default=256)
    points: int = Field(default=100)

    # "stdin_stdout" | "tcp_service" | "http_service"
    problem_type: str = Field(default="stdin_stdout", max_length=32, index=True)
    test_cases_json: str = Field(default="[]")                              # stdin_stdout
    judge_config_json: str = Field(default="{}", max_length=200_000)        # tcp_service / http_service
    # Optional starter pack — { "Dockerfile": "...", "app/main.py": "..." }
    # served via GET /api/v1/problems/{id}/starter for IDE seed.
    starter_files_json: str = Field(default="{}", max_length=400_000)
    # Optional bilingual overrides — JSON of shape:
    #   {"en": {"title": "...", "description": "..."},
    #    "zh": {"title": "...", "description": "..."}}
    # The frontend selects per-locale; the canonical `title`/`description`
    # columns above are the fallback when a locale is missing.
    i18n_json: str = Field(default="{}", max_length=80_000)

    created_at: datetime = Field(default_factory=datetime.utcnow, nullable=False)
