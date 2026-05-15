"""VibeArena FastAPI application."""
from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import __version__, redis_client
from .config import get_settings
from .database import init_db
from .routers import ai, auth, contests, sandbox as sandbox_router, submissions, ws

logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    redis_client.set_main_loop(asyncio.get_running_loop())
    await redis_client.connect()
    logger.info(
        "VibeArena backend ready | env=%s redis=%s upstream=%s",
        settings.app_env,
        "ok" if redis_client.is_alive() else "fallback",
        settings.ai_upstream_base_url,
    )
    try:
        yield
    finally:
        await redis_client.disconnect()


app = FastAPI(
    title="VibeArena Backend",
    description=(
        "Lightweight, high-impact backend for vibe-arena.dev — Token gateway, "
        "Docker code sandbox, and live leaderboard."
    ),
    version=__version__,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins or ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/v1/health")
def health():
    return {
        "status": "ok",
        "version": __version__,
        "redis": "ok" if redis_client.is_alive() else "fallback",
        "ai_configured": bool(settings.ai_upstream_api_key),
    }


@app.get("/")
def root():
    return JSONResponse(
        {
            "service": "vibe-arena-backend",
            "version": __version__,
            "docs": "/docs",
            "health": "/api/v1/health",
        }
    )


app.include_router(auth.router)
app.include_router(contests.router)
app.include_router(ai.router)
app.include_router(submissions.router)
app.include_router(sandbox_router.router)
app.include_router(ws.router)
