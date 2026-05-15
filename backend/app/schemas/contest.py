from __future__ import annotations

from datetime import datetime
from typing import List

from pydantic import BaseModel


class ContestOut(BaseModel):
    id: int
    title: str
    description: str
    status: str
    mode: str
    is_perpetual: bool
    start_time: datetime
    end_time: datetime
    token_grant: int
    # Bilingual overrides keyed by locale ("en"/"zh"); empty if not localized.
    # Shape: {"en": {"title": "...", "description": "..."}, "zh": {...}}
    i18n: dict = {}


class ProblemOut(BaseModel):
    id: int
    contest_id: int
    title: str
    description: str
    difficulty: str
    points: int
    problem_type: str
    time_limit_ms: int
    memory_limit_mb: int
    sample_cases: List[dict] = []   # public stdin/stdout samples only
    judge_config: dict = {}         # public-facing judge knobs (no secrets)
    # Bilingual overrides — same shape as ContestOut.i18n.
    i18n: dict = {}


class RegisterContestResponse(BaseModel):
    contest_id: int
    remaining_tokens: int
    score: int
