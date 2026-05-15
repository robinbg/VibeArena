"""Contest + Problem endpoints, plus per-contest registration."""
from __future__ import annotations

import json
from typing import List

from fastapi import APIRouter, HTTPException
from sqlmodel import select

from ..deps import CurrentUser, SessionDep
from ..models.contest import Contest
from ..models.problem import Problem
from ..models.registration import ContestRegistration
from ..schemas.contest import ContestOut, ProblemOut, RegisterContestResponse
from ..schemas.submission import LeaderboardSnapshot
from ..services import leaderboard

router = APIRouter(prefix="/api/v1", tags=["contests"])


def _safe_i18n(s: str) -> dict:
    try:
        v = json.loads(s or "{}")
        return v if isinstance(v, dict) else {}
    except json.JSONDecodeError:
        return {}


def _to_contest_out(c: Contest) -> ContestOut:
    return ContestOut(
        id=c.id or 0,
        title=c.title,
        description=c.description,
        status=c.status,
        mode=c.mode,
        is_perpetual=c.is_perpetual,
        start_time=c.start_time,
        end_time=c.end_time,
        token_grant=c.token_grant,
        i18n=_safe_i18n(getattr(c, "i18n_json", "") or "{}"),
    )


def _public_samples(test_cases_json: str) -> list[dict]:
    """Return only the first 1-2 cases as public samples; never leak hidden ones."""
    try:
        cases = json.loads(test_cases_json or "[]")
    except json.JSONDecodeError:
        return []
    publics: list[dict] = []
    for tc in cases:
        if tc.get("public"):
            publics.append({"input": tc.get("input", ""), "expected": tc.get("expected", "")})
    if not publics and cases:
        # Fallback: first case becomes the visible sample.
        first = cases[0]
        publics = [{"input": first.get("input", ""), "expected": first.get("expected", "")}]
    return publics[:2]


_PUBLIC_JUDGE_KEYS = {
    "port",
    "protocol",
    "duration_seconds",
    "concurrency",
    "correctness_ops",
    "qps_baseline",
    "p99_baseline_us",
    "memory_limit",
    "cpus",
    "command_set",
    "scoring",
}


def _public_judge_config(s: str) -> dict:
    try:
        cfg = json.loads(s or "{}")
    except json.JSONDecodeError:
        return {}
    return {k: v for k, v in cfg.items() if k in _PUBLIC_JUDGE_KEYS}


def _to_problem_out(p: Problem) -> ProblemOut:
    return ProblemOut(
        id=p.id or 0,
        contest_id=p.contest_id,
        title=p.title,
        description=p.description,
        difficulty=p.difficulty,
        points=p.points,
        problem_type=p.problem_type,
        time_limit_ms=p.time_limit_ms,
        memory_limit_mb=p.memory_limit_mb,
        sample_cases=_public_samples(p.test_cases_json) if p.problem_type == "stdin_stdout" else [],
        judge_config=_public_judge_config(p.judge_config_json),
        i18n=_safe_i18n(getattr(p, "i18n_json", "") or "{}"),
    )


@router.get("/contests", response_model=List[ContestOut])
def list_contests(session: SessionDep) -> List[ContestOut]:
    rows = session.exec(select(Contest).order_by(Contest.start_time.desc())).all()
    return [_to_contest_out(c) for c in rows]


@router.get("/contests/{contest_id}", response_model=ContestOut)
def get_contest(contest_id: int, session: SessionDep) -> ContestOut:
    c = session.get(Contest, contest_id)
    if c is None:
        raise HTTPException(404, "Contest not found")
    return _to_contest_out(c)


@router.get("/contests/{contest_id}/problems", response_model=List[ProblemOut])
def list_problems(contest_id: int, session: SessionDep) -> List[ProblemOut]:
    if session.get(Contest, contest_id) is None:
        raise HTTPException(404, "Contest not found")
    rows = session.exec(
        select(Problem).where(Problem.contest_id == contest_id).order_by(Problem.id.asc())
    ).all()
    return [_to_problem_out(p) for p in rows]


@router.get("/contests/{contest_id}/problems/{problem_id}", response_model=ProblemOut)
def get_problem(contest_id: int, problem_id: int, session: SessionDep) -> ProblemOut:
    p = session.get(Problem, problem_id)
    if p is None or p.contest_id != contest_id:
        raise HTTPException(404, "Problem not found")
    return _to_problem_out(p)


@router.get("/problems/{problem_id}/starter")
def get_problem_starter(problem_id: int, session: SessionDep) -> dict:
    """Returns the starter pack for a maintenance/iteration problem.

    The response shape is ``{problem_id, files: {<relpath>: <content>, ...}}``.
    Empty ``files`` means the problem doesn't ship a starter.
    """
    p = session.get(Problem, problem_id)
    if p is None:
        raise HTTPException(404, "Problem not found")
    try:
        files = json.loads(p.starter_files_json or "{}")
        if not isinstance(files, dict):
            files = {}
    except json.JSONDecodeError:
        files = {}
    return {"problem_id": problem_id, "files": files}


@router.post("/contests/{contest_id}/register", response_model=RegisterContestResponse)
def register_for_contest(
    contest_id: int, user: CurrentUser, session: SessionDep
) -> RegisterContestResponse:
    """Register the current user, granting the contest's token wallet."""
    contest = session.get(Contest, contest_id)
    if contest is None:
        raise HTTPException(404, "Contest not found")

    existing = session.exec(
        select(ContestRegistration).where(
            ContestRegistration.user_id == user.id,
            ContestRegistration.contest_id == contest_id,
        )
    ).first()
    if existing is not None:
        return RegisterContestResponse(
            contest_id=contest_id,
            remaining_tokens=existing.remaining_tokens,
            score=existing.score,
        )

    reg = ContestRegistration(
        user_id=user.id or 0,
        contest_id=contest_id,
        remaining_tokens=contest.token_grant,
        score=0,
        problems_solved=0,
    )
    session.add(reg)
    session.commit()
    session.refresh(reg)
    return RegisterContestResponse(
        contest_id=contest_id,
        remaining_tokens=reg.remaining_tokens,
        score=reg.score,
    )


@router.get("/contests/{contest_id}/me", response_model=RegisterContestResponse)
def my_status(
    contest_id: int, user: CurrentUser, session: SessionDep
) -> RegisterContestResponse:
    reg = session.exec(
        select(ContestRegistration).where(
            ContestRegistration.user_id == user.id,
            ContestRegistration.contest_id == contest_id,
        )
    ).first()
    if reg is None:
        raise HTTPException(404, "Not registered for this contest")
    return RegisterContestResponse(
        contest_id=contest_id, remaining_tokens=reg.remaining_tokens, score=reg.score
    )


@router.get("/contests/{contest_id}/leaderboard", response_model=LeaderboardSnapshot)
def get_leaderboard(contest_id: int, session: SessionDep) -> LeaderboardSnapshot:
    if session.get(Contest, contest_id) is None:
        raise HTTPException(404, "Contest not found")
    return leaderboard.build_snapshot(session, contest_id)
