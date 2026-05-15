# VibeArena Backend

Lightweight, high-impact FastAPI backend for **vibe-arena.dev**. Designed to run
on a single 4C8G VPS — no GPU, no MySQL, no Kafka — while still proving three
things to a customer:

1. **Token-metered AI gateway** — every chat request is proxied, charged and
   audited. Out of tokens? Server says no.
2. **Docker-isolated judging sandbox** — submitted code runs in a
   network-disabled, read-only, non-root container with strict CPU / memory /
   PID limits.
3. **Live WebSocket leaderboard** — Redis Pub/Sub fans out scoreboard updates
   to every connected browser the instant a submission is judged or a token is
   spent.

---

## Stack

| Layer       | Choice                                         |
| ----------- | ---------------------------------------------- |
| Web         | FastAPI 0.115 + Uvicorn (async, OpenAPI free)  |
| ORM / DB    | SQLModel + SQLite (single file; WAL enabled)   |
| Realtime    | Redis Pub/Sub *(fallback: in-process broker)*  |
| Auth        | JWT (PyJWT) + bcrypt (passlib)                 |
| AI upstream | OpenAI-compatible HTTP (DeepSeek, OpenAI, …)   |
| Sandbox     | Python `docker` SDK *(fallback: docker CLI)*   |

---

## Quickstart (local, no Docker)

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# edit .env — at minimum set AI_UPSTREAM_API_KEY

python -m scripts.seed_public_demo # creates safe public demo data
uvicorn app.main:app --reload      # http://localhost:8000/docs
```

Demo logins (created by the public seed script):

| identifier (username **or** email) | password | role    |
| ---------------------------------- | -------- | ------- |
| `admin` / `admin@example.com`      | `admin`  | admin   |
| `contestant` / `contestant@example.com` | `user` | player |

The public seed creates one harmless demo contest. Production contests, hidden
tests, generators, scoring baselines, and reference solutions are deliberately
kept outside the open-source repository.

> **Without Redis**: the gateway/leaderboard still works — falls back to a
> single-process broker. Run `redis-server` (or use the compose file) for
> multi-process / multi-host deployments.
>
> **Without Docker**: submissions return `CE: No Docker runtime available`.
> Install Docker on the host or set `SANDBOX_USE_CLI=true` if the daemon is
> reachable only via the CLI.

## Quickstart (compose, full stack)

```bash
cp .env.example .env
docker compose up --build
```

That brings up Redis + the API. The API container talks to the host's docker
daemon via the mounted socket so it can spawn sandbox containers.

---

## API map

All endpoints are versioned under `/api/v1`. Full schema lives at `/docs`.

### Auth

| Method | Path                      | Body / Query                     | Returns                          |
| ------ | ------------------------- | -------------------------------- | -------------------------------- |
| POST   | `/auth/register`          | `{username, password}`           | `{access_token, expires_in, user}` |
| POST   | `/auth/login`             | `{username, password}`           | same as above                    |
| GET    | `/user/profile`           | *(Bearer)*                       | `{remaining_tokens, ...}`        |

### Contests + Problems

| Method | Path                                          | Notes                                       |
| ------ | --------------------------------------------- | ------------------------------------------- |
| GET    | `/contests`                                   | List contests                               |
| GET    | `/contests/{id}`                              | One contest                                 |
| GET    | `/contests/{id}/problems`                     | Problems (hidden test cases stripped)       |
| POST   | `/contests/{id}/register`                     | Register & receive `token_grant` tokens     |
| GET    | `/contests/{id}/me`                           | Your wallet + score for this contest        |
| GET    | `/contests/{id}/leaderboard`                  | One-shot snapshot                           |
| GET    | `/problems/{id}/starter`                      | Starter pack `{files: {<path>: <body>}}` for maintenance/iteration problems |

### AI Gateway

`POST /api/v1/ai/chat/completions` — OpenAI-compatible body. Required extra
field: `contest_id` (which wallet to charge).

```jsonc
// Request
{
  "contest_id": 1,
  "stream": true,
  "model": "deepseek-chat",
  "messages": [{"role": "user", "content": "Help me solve A+B"}]
}
```

When `stream: true` the response is `text/event-stream`. Beyond standard
OpenAI deltas the gateway emits a final `event: usage` SSE frame with
`prompt_tokens`, `completion_tokens` and the **new wallet balance** so the UI
can update without polling, then a `data: [DONE]`.

When the wallet is empty: HTTP `402 Insufficient Tokens for this contest`.

### Submissions

| Method | Path                          | Notes                                                  |
| ------ | ----------------------------- | ------------------------------------------------------ |
| POST   | `/submissions`                | `{problem_id, language, code?, files?}` → 201 + id     |
| GET    | `/submissions/{id}`           | Poll for status / score / metrics                      |
| GET    | `/submissions?contest_id=…`   | List your submissions                                  |

Status values: `Pending → Running → AC | WA | TLE | RTE | CE`.

Two flavours, dispatched by `Problem.problem_type`:

* **`stdin_stdout`** — submit `code` (single source file). The judge runs the
  hardened Python sandbox (`sandbox.py`).
* **`tcp_service`** — submit `files` (`{"Dockerfile": "...", "server.py": "...", ...}`).
  The judge builds the image, runs the container with the problem's per-judge
  resource limits, then runs correctness + benchmark against `127.0.0.1:<port>`.
* **`http_service`** — submit `files` for a maintenance-style challenge. The
  judge boots the container, polls a configurable `ready_path` (default
  `/healthz`), then runs a list of *tasks* — each scored independently with one
  of four strategies (`http_assertions`, `latency_tier`, `accuracy`,
  `idempotency`). See `http_judge.py`. The contest spec lives in the problem's
  `judge_config_json`; the buggy starter pack lives in `starter_files_json`
  and is downloadable via `GET /api/v1/problems/{id}/starter`.
* **`optimization`** — submit `code` (single Python file) for an iterative
  improvement contest. Each *instance* (N customers, M drones, capacity, seed)
  is generated deterministically by the judge, run through the sandbox, and
  scored as `round(min(bonus_cap × max_pts, max_pts × baseline / your_dist))`
  where `baseline` is computed at judge time (NN+2-opt). Invalid output
  (missed customer, capacity overflow, parse error) scores `0` for that
  instance. See `optimization_judge.py`. Combined with the registration's
  best-of-per-problem delta logic, every resubmission can only **raise** your
  contest score — perfect for SA / GA / tabu-search exploration.
* **`ml_classification`** — submit `code` for a black-box ML contest. The
  judge generates a deterministic dataset (with double-hashed ids), splits
  it 70 / 10 / 20 for train / public / private, mounts `train.csv` and
  `test.csv` read-only at `/data`, and runs your code in the heavier
  `vibearena/ml-sandbox:latest` image (numpy + pandas + sklearn) with
  per-problem CPU / memory / wall-time caps. The contestant prints
  `customer_id,probability` for every test row to stdout; the judge scores
  AUC on the **private** split: `score = max_pts × max(0, 2×AUC − 1)`. See
  `ml_judge.py`. Per-problem `judge_config.daily_limit` (e.g. 5) is
  enforced at submission time with HTTP 429.

The `metrics` field on `SubmissionOut` is populated for `tcp_service` runs
with the QPS / P99 breakdown, for `http_service` runs with per-task scores
and details, for `optimization` runs with per-instance baseline / your
distance / improvement-percent / score, and for `ml_classification` runs
with dataset summary, per-split AUC + F1, and the score breakdown.

### Live leaderboard (WebSocket)

```
WS /api/v1/ws/leaderboard/{contest_id}
```

Server first sends a `leaderboard.snapshot` frame, then streams
`leaderboard.update` frames whenever:

* a submission is judged, or
* a token-debit (chat-completion) is settled.

A `ping` frame is sent every 20 s to keep proxies happy.

---

## Demo script (the "wow moments")

1. **Token cap demo** — log in as `alice`, spam the AI a few times, watch the
   gateway hard-stop with `402 Insufficient Tokens`.
2. **Sandbox safety demo** — submit `import os; os.system('rm -rf /')`. The
   container has no network, read-only fs, runs as nobody — you'll see
   `RTE: Permission denied` in the result.
3. **Real-time leaderboard** — open `/ws/leaderboard/{id}` from two browsers.
   Submit AC code from one, watch the other repaint instantly.

---

## Project layout

```
backend/
├── app/
│   ├── main.py            # FastAPI factory + lifespan
│   ├── config.py          # pydantic-settings
│   ├── database.py        # SQLite engine, WAL, FK pragmas
│   ├── redis_client.py    # Redis async client + in-process fallback
│   ├── security.py        # JWT + bcrypt
│   ├── deps.py            # FastAPI auth dependency
│   ├── models/            # SQLModel tables
│   ├── schemas/           # Pydantic request/response models
│   ├── routers/           # auth, contests, ai, submissions, ws
│   ├── services/
│   │   ├── ai_gateway.py    # SSE proxy + token debit + audit log
│   │   ├── sandbox.py       # stdin/stdout judge (docker)
│   │   ├── service_judge.py # TCP-service judge (Dockerfile build + RESP bench)
│   │   └── leaderboard.py   # snapshot + Redis broadcast
│   └── utils/tokens.py    # tiktoken estimator
├── scripts/seed.py
├── requirements.txt
├── Dockerfile
└── docker-compose.yml
```
