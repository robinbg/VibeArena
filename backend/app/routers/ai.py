"""AI Gateway endpoint — proxies to upstream and meters tokens."""
from __future__ import annotations

import json

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse

from ..config import get_settings
from ..deps import CurrentUser, SessionDep
from ..schemas.ai import ChatCompletionRequest
from ..services import ai_gateway
from ..services.model_catalog import list_models

router = APIRouter(prefix="/api/v1/ai", tags=["ai-gateway"])


@router.get("/models")
def list_available_models() -> dict:
    """Curated allowlist of upstream models exposed to contestants.

    Each entry carries a friendly label, vendor family, reasoning hint, and a
    one-line description so the IDE chat panel can render a model selector
    without hard-coding metadata client-side.
    """
    settings = get_settings()
    return {
        "default": settings.ai_default_model,
        "upstream": settings.ai_upstream_base_url,
        "models": list_models(),
    }


@router.post("/chat/completions")
async def chat_completions(
    payload: ChatCompletionRequest, user: CurrentUser, session: SessionDep
):
    if payload.stream:
        try:
            ai_gateway.precheck(session, user.id or 0, payload)
        except ai_gateway.GatewayError as exc:
            raise HTTPException(status_code=exc.status_code, detail=exc.detail)

        generator = ai_gateway.stream_chat(session=session, user=user, req=payload)

        async def _wrapped():
            try:
                async for chunk in generator:
                    yield chunk
            except ai_gateway.GatewayError as exc:
                yield (
                    "event: error\ndata: "
                    + json.dumps({"status": exc.status_code, "detail": exc.detail})
                    + "\n\n"
                ).encode("utf-8")

        return StreamingResponse(
            _wrapped(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache, no-transform",
                "Connection": "keep-alive",
                "X-Accel-Buffering": "no",
            },
        )

    try:
        result, _ = await ai_gateway.non_stream_chat(
            session=session, user=user, req=payload
        )
    except ai_gateway.GatewayError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail)
    return result
