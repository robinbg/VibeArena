"""Seed a small public demo contest.

This file is safe for the open-source repository. Production contests, hidden
tests, generators, and reference solutions should live outside the public repo.

Run from the backend/ folder:

    python -m scripts.seed_public_demo
"""
from __future__ import annotations

import json
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlmodel import select  # noqa: E402

from app.database import init_db, session_scope  # noqa: E402
from app.models.contest import Contest  # noqa: E402
from app.models.problem import Problem  # noqa: E402
from app.models.user import User  # noqa: E402
from app.security import hash_password  # noqa: E402


PERPETUAL_END = datetime(2099, 12, 31, 23, 59, 59)


def _ensure_user(username: str, email: str, password: str, role: str = "player") -> None:
    with session_scope() as session:
        existing = session.exec(select(User).where(User.username == username)).first()
        if existing:
            return
        session.add(
            User(
                username=username,
                email=email,
                hashed_password=hash_password(password),
                role=role,
            )
        )


def _ensure_demo_contest() -> None:
    with session_scope() as session:
        existing = session.exec(select(Contest).where(Contest.title == "VibeArena Demo Cup")).first()
        if existing:
            return

        contest = Contest(
            title="VibeArena Demo Cup",
            description="A tiny public demo contest with harmless sample problems.",
            status="active",
            mode="vibe",
            is_perpetual=True,
            start_time=datetime.utcnow(),
            end_time=PERPETUAL_END,
            token_grant=50_000,
            i18n_json=json.dumps(
                {
                    "zh": {
                        "title": "VibeArena 演示赛",
                        "description": "一个只包含安全样例题的公开演示比赛。",
                    },
                    "en": {
                        "title": "VibeArena Demo Cup",
                        "description": "A tiny public demo contest with harmless sample problems.",
                    },
                }
            ),
        )
        session.add(contest)
        session.commit()
        session.refresh(contest)

        problems = [
            Problem(
                contest_id=contest.id,
                title="A+B",
                description="Read two integers and print their sum.",
                difficulty="easy",
                points=100,
                problem_type="stdin_stdout",
                time_limit_ms=1000,
                memory_limit_mb=128,
                test_cases_json=json.dumps(
                    [
                        {"input": "1 2\n", "expected": "3\n", "public": True},
                        {"input": "40 2\n", "expected": "42\n", "public": True},
                        {"input": "-5 8\n", "expected": "3\n", "public": False},
                    ]
                ),
            ),
            Problem(
                contest_id=contest.id,
                title="Reverse",
                description="Read one line and print it reversed.",
                difficulty="easy",
                points=100,
                problem_type="stdin_stdout",
                time_limit_ms=1000,
                memory_limit_mb=128,
                test_cases_json=json.dumps(
                    [
                        {"input": "vibe\n", "expected": "ebiv\n", "public": True},
                        {"input": "arena\n", "expected": "anera\n", "public": True},
                        {"input": "abc def\n", "expected": "fed cba\n", "public": False},
                    ]
                ),
            ),
        ]
        for problem in problems:
            session.add(problem)


def main() -> None:
    init_db()
    _ensure_user("admin", "admin@example.com", "admin", "admin")
    _ensure_user("contestant", "contestant@example.com", "user", "player")
    _ensure_demo_contest()
    print("Seeded public demo data.")


if __name__ == "__main__":
    main()
