"""Submission endpoints: create + poll + list."""
from __future__ import annotations

import json
import logging
from datetime import datetime, timedelta
from typing import Any, Dict, List

from fastapi import APIRouter, BackgroundTasks, HTTPException
from sqlmodel import select

from ..database import session_scope
from ..deps import CurrentUser, SessionDep
from ..models.contest import Contest
from ..models.problem import Problem
from ..models.registration import ContestRegistration
from ..models.submission import Submission
from ..schemas.submission import SubmissionCreate, SubmissionOut
from ..services import (
    http_judge,
    leaderboard,
    ml_judge,
    optimization_judge,
    sandbox,
    service_judge,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1", tags=["submissions"])


def _safe_json(s: str) -> Any:
    try:
        return json.loads(s or "")
    except (json.JSONDecodeError, TypeError):
        return None


def _to_out(s: Submission) -> SubmissionOut:
    metrics = _safe_json(s.metrics_json) or {}
    return SubmissionOut(
        id=s.id or 0,
        user_id=s.user_id,
        contest_id=s.contest_id,
        problem_id=s.problem_id,
        language=s.language,
        status=s.status,
        score=s.score,
        test_cases_passed=s.test_cases_passed,
        test_cases_total=s.test_cases_total,
        time_ms=s.time_ms,
        memory_kb=s.memory_kb,
        error_message=s.error_message,
        metrics=metrics if isinstance(metrics, dict) else {},
        code=s.code or "",
        files=_safe_json(s.files_json) if s.files_json else None,
        submitted_at=s.submitted_at,
        judged_at=s.judged_at,
    )


# ---------------------------------------------------------------------------
# Background judging
# ---------------------------------------------------------------------------

def _judge_stdin_stdout(session, sub: Submission, problem: Problem) -> None:
    try:
        cases = json.loads(problem.test_cases_json or "[]")
    except json.JSONDecodeError:
        cases = []

    report = sandbox.judge(
        code=sub.code,
        language=sub.language,
        test_cases=cases,
        points=problem.points,
        time_limit_ms=problem.time_limit_ms,
    )

    sub.status = report.status
    sub.score = report.score
    sub.test_cases_passed = report.passed
    sub.test_cases_total = report.total
    sub.time_ms = report.time_ms
    sub.memory_kb = report.memory_kb
    sub.error_message = report.error or (
        report.cases[-1].stderr[:400] if report.cases and report.cases[-1].stderr else None
    )
    sub.metrics_json = json.dumps(
        {
            "cases": [
                {"status": c.status, "passed": c.passed, "time_ms": c.time_ms}
                for c in report.cases
            ]
        }
    )


def _judge_tcp_service(session, sub: Submission, problem: Problem) -> None:
    try:
        files = json.loads(sub.files_json or "{}")
    except json.JSONDecodeError:
        files = {}
    try:
        cfg = json.loads(problem.judge_config_json or "{}")
    except json.JSONDecodeError:
        cfg = {}

    if not isinstance(files, dict) or not files:
        sub.status = "CE"
        sub.error_message = "submission has no files (need at least Dockerfile)"
        sub.test_cases_total = int(cfg.get("correctness_ops", 1000))
        sub.metrics_json = json.dumps({"config": cfg})
        return

    report = service_judge.judge(
        submission_id=sub.id or 0,
        files=files,
        judge_config=cfg,
    )

    sub.status = report.status
    sub.score = report.score
    sub.test_cases_passed = report.passed
    sub.test_cases_total = report.total
    sub.time_ms = report.time_ms
    sub.memory_kb = report.memory_kb
    sub.error_message = report.error
    sub.metrics_json = json.dumps(report.metrics)


def _judge_http_service(session, sub: Submission, problem: Problem) -> None:
    try:
        files = json.loads(sub.files_json or "{}")
    except json.JSONDecodeError:
        files = {}
    try:
        cfg = json.loads(problem.judge_config_json or "{}")
    except json.JSONDecodeError:
        cfg = {}

    if not isinstance(files, dict) or not files:
        sub.status = "CE"
        sub.error_message = "submission has no files (need at least Dockerfile)"
        sub.test_cases_total = len(cfg.get("tasks") or [])
        sub.metrics_json = json.dumps({"config": cfg})
        return

    report = http_judge.judge(
        submission_id=sub.id or 0,
        files=files,
        judge_config=cfg,
    )

    sub.status = report.status
    sub.score = report.score
    sub.test_cases_passed = report.passed
    sub.test_cases_total = report.total
    sub.time_ms = report.time_ms
    sub.memory_kb = report.memory_kb
    sub.error_message = report.error
    sub.metrics_json = json.dumps(report.metrics)


def _judge_ml_classification(session, sub: Submission, problem: Problem) -> None:
    try:
        cfg = json.loads(problem.judge_config_json or "{}")
    except json.JSONDecodeError:
        cfg = {}
    if not sub.code:
        sub.status = "CE"
        sub.error_message = "ml_classification problems require 'code'"
        sub.test_cases_total = 1
        sub.metrics_json = json.dumps({"config": cfg})
        return
    report = ml_judge.judge(code=sub.code, language=sub.language, judge_config=cfg)
    sub.status = report.status
    sub.score = report.score
    sub.test_cases_passed = report.passed
    sub.test_cases_total = report.total
    sub.time_ms = report.time_ms
    sub.memory_kb = report.memory_kb
    sub.error_message = report.error
    sub.metrics_json = json.dumps(report.metrics)


def _judge_optimization(session, sub: Submission, problem: Problem) -> None:
    try:
        cfg = json.loads(problem.judge_config_json or "{}")
    except json.JSONDecodeError:
        cfg = {}

    if not sub.code:
        sub.status = "CE"
        sub.error_message = "optimization problems require 'code'"
        sub.test_cases_total = len(cfg.get("instances") or [])
        sub.metrics_json = json.dumps({"config": cfg})
        return

    report = optimization_judge.judge(
        code=sub.code, language=sub.language, judge_config=cfg,
    )
    sub.status = report.status
    sub.score = report.score
    sub.test_cases_passed = report.passed
    sub.test_cases_total = report.total
    sub.time_ms = report.time_ms
    sub.memory_kb = report.memory_kb
    sub.error_message = report.error
    sub.metrics_json = json.dumps(report.metrics)


def _judge_in_background(submission_id: int) -> None:
    """Runs in FastAPI's BackgroundTasks (own thread, own DB session)."""
    try:
        with session_scope() as session:
            sub = session.get(Submission, submission_id)
            if sub is None:
                return
            problem = session.get(Problem, sub.problem_id)
            if problem is None:
                sub.status = "RTE"
                sub.error_message = "Problem disappeared"
                sub.judged_at = datetime.utcnow()
                session.add(sub)
                session.commit()
                return

            sub.status = "Running"
            session.add(sub)
            session.commit()

            try:
                if problem.problem_type == "tcp_service":
                    _judge_tcp_service(session, sub, problem)
                elif problem.problem_type == "http_service":
                    _judge_http_service(session, sub, problem)
                elif problem.problem_type == "optimization":
                    _judge_optimization(session, sub, problem)
                elif problem.problem_type == "ml_classification":
                    _judge_ml_classification(session, sub, problem)
                else:
                    _judge_stdin_stdout(session, sub, problem)
            except Exception as exc:  # noqa: BLE001 -- defensive
                logger.exception("Judge crashed: %s", exc)
                sub.status = "RTE"
                sub.error_message = f"judge crashed: {exc}"
            finally:
                sub.judged_at = datetime.utcnow()
                session.add(sub)

            # Update the contest registration score (best-of for this problem).
            reg = session.exec(
                select(ContestRegistration).where(
                    ContestRegistration.user_id == sub.user_id,
                    ContestRegistration.contest_id == sub.contest_id,
                )
            ).first()

            if reg is not None:
                prior = session.exec(
                    select(Submission).where(
                        Submission.user_id == sub.user_id,
                        Submission.contest_id == sub.contest_id,
                        Submission.problem_id == sub.problem_id,
                        Submission.id != sub.id,
                    )
                ).all()
                prior_best = max((p.score for p in prior), default=0)
                delta = max(0, sub.score - prior_best)
                reg.score = (reg.score or 0) + delta
                if sub.status == "AC" and prior_best < problem.points:
                    reg.problems_solved = (reg.problems_solved or 0) + 1
                reg.last_submission_at = sub.judged_at
                session.add(reg)

            session.commit()

            try:
                leaderboard.broadcast_threadsafe(
                    session, sub.contest_id, reason="submission.judged"
                )
            except Exception as exc:  # noqa: BLE001
                logger.warning("Leaderboard broadcast failed: %s", exc)
    except Exception as exc:  # noqa: BLE001 -- never let the worker silently die
        logger.exception("Background judge failed: %s", exc)


# ---------------------------------------------------------------------------
# HTTP endpoints
# ---------------------------------------------------------------------------

@router.post("/submissions", response_model=SubmissionOut, status_code=201)
def create_submission(
    payload: SubmissionCreate,
    background: BackgroundTasks,
    user: CurrentUser,
    session: SessionDep,
) -> SubmissionOut:
    problem = session.get(Problem, payload.problem_id)
    if problem is None:
        raise HTTPException(404, "Problem not found")
    contest = session.get(Contest, problem.contest_id)
    if contest is None:
        raise HTTPException(404, "Contest not found")

    reg = session.exec(
        select(ContestRegistration).where(
            ContestRegistration.user_id == user.id,
            ContestRegistration.contest_id == contest.id,
        )
    ).first()
    if reg is None:
        raise HTTPException(403, "You must register for the contest first")

    # ----- Per-problem daily submission cap (anti-cheat for ML/optimization) -----
    pcfg = _safe_json(problem.judge_config_json) or {}
    daily_limit = pcfg.get("daily_limit")
    if isinstance(daily_limit, int) and daily_limit > 0:
        since = datetime.utcnow() - timedelta(hours=24)
        recent = session.exec(
            select(Submission).where(
                Submission.user_id == user.id,
                Submission.problem_id == problem.id,
                Submission.submitted_at >= since,
            )
        ).all()
        if len(recent) >= daily_limit:
            oldest = min(s.submitted_at for s in recent)
            cooldown = (oldest + timedelta(hours=24) - datetime.utcnow()).total_seconds()
            raise HTTPException(
                429,
                f"Daily submission limit reached ({daily_limit}/24h). "
                f"Try again in {int(cooldown // 60)}m {int(cooldown % 60)}s.",
            )

    # ----- Per-problem-type validation -----
    if problem.problem_type in ("tcp_service", "http_service"):
        files: Dict[str, str] = payload.files or {}
        if payload.code and not files:
            # Convenience: a one-file Dockerfile may be inlined as `code`.
            files = {"Dockerfile": payload.code}
        if not files:
            raise HTTPException(
                400,
                f"{problem.problem_type} problems require 'files' (must include Dockerfile)",
            )
        if "Dockerfile" not in files:
            raise HTTPException(
                400,
                f"{problem.problem_type} submission must contain a 'Dockerfile' entry",
            )

        cfg = _safe_json(problem.judge_config_json) or {}
        if problem.problem_type == "tcp_service":
            total_cases = int(cfg.get("correctness_ops", 1000))
        else:  # http_service
            total_cases = len(cfg.get("tasks") or [])
        sub = Submission(
            user_id=user.id or 0,
            contest_id=contest.id or 0,
            problem_id=problem.id or 0,
            language=payload.language,
            code="",
            files_json=json.dumps(files),
            status="Pending",
            test_cases_total=total_cases,
        )
    else:
        if (payload.language or "").lower() not in sandbox.language_aliases():
            raise HTTPException(400, f"Unsupported language: {payload.language}")
        if not payload.code:
            raise HTTPException(
                400,
                f"{problem.problem_type} problems require 'code'",
            )
        if problem.problem_type == "optimization":
            cfg = _safe_json(problem.judge_config_json) or {}
            total_cases = len(cfg.get("instances") or [])
        elif problem.problem_type == "ml_classification":
            total_cases = 1
        else:
            try:
                cases = json.loads(problem.test_cases_json or "[]")
            except json.JSONDecodeError:
                cases = []
            total_cases = len(cases)
        sub = Submission(
            user_id=user.id or 0,
            contest_id=contest.id or 0,
            problem_id=problem.id or 0,
            language=payload.language,
            code=payload.code,
            status="Pending",
            test_cases_total=total_cases,
        )

    session.add(sub)
    session.commit()
    session.refresh(sub)

    background.add_task(_judge_in_background, sub.id or 0)
    return _to_out(sub)


@router.get("/submissions/{submission_id}", response_model=SubmissionOut)
def get_submission(submission_id: int, user: CurrentUser, session: SessionDep) -> SubmissionOut:
    sub = session.get(Submission, submission_id)
    if sub is None:
        raise HTTPException(404, "Submission not found")
    if sub.user_id != user.id and user.role != "admin":
        raise HTTPException(403, "Forbidden")
    return _to_out(sub)


@router.get("/submissions", response_model=List[SubmissionOut])
def list_my_submissions(
    user: CurrentUser, session: SessionDep, contest_id: int | None = None, limit: int = 50
) -> List[SubmissionOut]:
    stmt = select(Submission).where(Submission.user_id == user.id)
    if contest_id is not None:
        stmt = stmt.where(Submission.contest_id == contest_id)
    stmt = stmt.order_by(Submission.submitted_at.desc()).limit(limit)
    return [_to_out(s) for s in session.exec(stmt).all()]
