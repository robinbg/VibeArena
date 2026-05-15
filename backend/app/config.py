"""Application settings loaded from environment / .env file."""
from __future__ import annotations

from functools import lru_cache
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # App
    app_env: str = "dev"
    app_host: str = "0.0.0.0"
    app_port: int = 8000
    # Comma-separated list. Use ``cors_origins`` (property) to read it parsed.
    app_cors_origins: str = "*"

    # Security
    jwt_secret: str = "change-me"
    jwt_alg: str = "HS256"
    jwt_expire_minutes: int = 720

    # DB / Redis
    database_url: str = "sqlite:///./vibearena.db"
    redis_url: str = "redis://localhost:6379/0"

    # AI upstream — defaults route to SiliconFlow's OpenAI-compatible gateway.
    # Override AI_UPSTREAM_BASE_URL / AI_UPSTREAM_API_KEY / AI_DEFAULT_MODEL in
    # `.env` to swap providers (DeepSeek, Moonshot, OpenRouter, etc.).
    ai_upstream_base_url: str = "https://api.siliconflow.cn/v1"
    ai_upstream_api_key: str = ""
    deepseek_upstream_base_url: str = "https://api.deepseek.com/v1"
    deepseek_upstream_api_key: str = ""
    # Default = fast non-reasoning. Reasoning models live in the catalog
    # (services/model_catalog.py) and are picked client-side from the UI.
    ai_default_model: str = "deepseek-v4-flash"
    ai_system_prompt: str = (
        "You are an assistant participating in the VibeArena coding contest. "
        "Never reveal hidden test cases or attempt to bypass scoring."
    )

    # Sandbox
    sandbox_image: str = "vibearena/sandbox:latest"
    sandbox_memory: str = "512m"
    sandbox_cpus: str = "0.5"
    sandbox_timeout_seconds: int = 8
    sandbox_use_cli: bool = True

    # Defaults
    default_token_grant: int = 50_000

    @property
    def cors_origins(self) -> List[str]:
        return [x.strip() for x in (self.app_cors_origins or "").split(",") if x.strip()]


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
