# VibeArena

VibeArena is an AI-assisted coding contest platform. The public repository is
intended to show the product shell and infrastructure:

- React/Vite frontend
- FastAPI backend
- JWT auth and token-metered AI gateway
- submission APIs and leaderboard plumbing
- Docker-based sandbox/judge integration
- a small public demo seed

Production contest assets are intentionally not part of this repository. Hidden
tests, problem generators, reference solutions, benchmark baselines, red-team
logs, and deployment secrets belong in private repositories or secret stores.

## Repository Boundary

Public:

- `src/`
- `public/`
- `backend/app/`
- `backend/sandbox-images/`
- `backend/tests/`
- `backend/scripts/seed_public_demo.py`
- `.env.example` and `backend/.env.example`

Private:

- real `.env` files
- SQLite databases and backups
- generated contest assets
- hidden tests and judge internals for live contests
- reference solutions for unreleased contests
- red-team validation logs and candidate problem banks
- production deployment and infrastructure secrets

## Local Quickstart

Frontend:

```bash
npm install
npm run dev
```

Backend:

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
python -m scripts.seed_public_demo
uvicorn app.main:app --reload
```

## Security

Do not commit production secrets or contest assets. If a secret is accidentally
pushed, rotate it immediately and remove it from git history before considering
the incident closed.

## License

This public source release uses `AGPL-3.0-only`. Production contest assets,
hidden tests, reference solutions, and deployment secrets are not included in
this repository.
