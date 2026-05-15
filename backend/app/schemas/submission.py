from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, Optional

from pydantic import BaseModel, Field, model_validator


class SubmissionCreate(BaseModel):
    problem_id: int
    language: str = Field(default="python")
    # For stdin_stdout problems — single-file source.
    code: Optional[str] = Field(default=None, max_length=200_000)
    # For tcp_service problems — dict of {relative_path: file_contents}. Must
    # contain a "Dockerfile" at the root.
    files: Optional[Dict[str, str]] = None

    @model_validator(mode="after")
    def _at_least_one_payload(self):
        if not self.code and not self.files:
            raise ValueError("Either 'code' or 'files' must be provided")
        return self


class SubmissionOut(BaseModel):
    id: int
    user_id: int
    contest_id: int
    problem_id: int
    language: str
    status: str
    score: int
    test_cases_passed: int
    test_cases_total: int
    time_ms: Optional[int] = None
    memory_kb: Optional[int] = None
    error_message: Optional[str] = None
    metrics: Dict[str, Any] = {}
    code: str = ""
    files: Optional[Dict[str, str]] = None
    submitted_at: datetime
    judged_at: Optional[datetime] = None


class LeaderboardEntry(BaseModel):
    rank: int
    user_id: int
    username: str
    score: int
    problems_solved: int
    remaining_tokens: int
    last_submission_at: Optional[datetime] = None


class LeaderboardSnapshot(BaseModel):
    contest_id: int
    entries: list[LeaderboardEntry]
    updated_at: datetime
