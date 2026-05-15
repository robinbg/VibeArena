"""AI Gateway: token metering + SSE streaming proxy.

Flow per request (see /api/v1/ai/chat/completions):
  1. Verify the player has a registration on `contest_id` and remaining_tokens > 0.
  2. Inject the contest's system prompt (anti-cheat) at the head of `messages`.
  3. Forward to the configured upstream (OpenAI-compatible /chat/completions).
  4. Stream every chunk back to the caller as SSE while we count completion
     tokens. When upstream supplies an authoritative `usage` object (DeepSeek,
     OpenAI both do in stream_options.include_usage mode) we trust it.
  5. After the stream finishes, atomically debit the wallet and write a TokenLog.
"""
from __future__ import annotations

import json
import logging
import uuid
from datetime import datetime
from typing import AsyncIterator, Optional, Tuple

import httpx
from sqlmodel import Session, select

from .. import redis_client
from ..config import get_settings
from ..models.registration import ContestRegistration
from ..models.token_log import TokenLog
from ..models.user import User
from ..schemas.ai import ChatCompletionRequest
from ..utils.tokens import estimate_messages_tokens, estimate_tokens
from . import leaderboard
from .model_catalog import (
    billing_multiplier as _billing_multiplier,
    is_allowed as _model_allowed,
    supports_forced_tool_choice as _supports_forced_tool_choice,
)

logger = logging.getLogger(__name__)
_settings = get_settings()


class GatewayError(Exception):
    def __init__(self, status_code: int, detail: str):
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


def _get_registration(session: Session, user_id: int, contest_id: int) -> ContestRegistration:
    stmt = select(ContestRegistration).where(
        ContestRegistration.user_id == user_id,
        ContestRegistration.contest_id == contest_id,
    )
    reg = session.exec(stmt).first()
    if reg is None:
        raise GatewayError(404, "Not registered for this contest")
    return reg


def precheck(session: Session, user_id: int, req: ChatCompletionRequest) -> ContestRegistration:
    """Fail fast (synchronously) before kicking off the SSE generator."""
    if req.contest_id is None:
        raise GatewayError(400, "contest_id is required")
    reg = _get_registration(session, user_id, req.contest_id)
    if reg.remaining_tokens <= 0:
        raise GatewayError(402, "Insufficient Tokens for this contest")
    # Allowlist enforcement: reject any model id that isn't in the curated
    # catalog. `model=None` is fine — it means "use the platform default".
    if req.model is not None and not _model_allowed(req.model):
        raise GatewayError(400, f"Model '{req.model}' is not in the platform allowlist")
    model = req.model or _settings.ai_default_model
    if not _upstream_api_key(model):
        raise GatewayError(503, f"AI upstream not configured for model '{model}'")
    return reg


async def _debit_and_log(
    session: Session,
    user_id: int,
    contest_id: int,
    model: str,
    prompt_tokens: int,
    completion_tokens: int,
    request_id: str,
) -> int:
    """Atomically debit wallet, write the audit log, and broadcast leaderboard."""
    reg = _get_registration(session, user_id, contest_id)
    multiplier = _billing_multiplier(model)
    charged_prompt_tokens = prompt_tokens * multiplier
    charged_completion_tokens = completion_tokens * multiplier
    total = charged_prompt_tokens + charged_completion_tokens
    reg.remaining_tokens = max(0, reg.remaining_tokens - total)
    session.add(reg)
    session.add(
        TokenLog(
            user_id=user_id,
            contest_id=contest_id,
            model=model,
            prompt_tokens=charged_prompt_tokens,
            completion_tokens=charged_completion_tokens,
            total_tokens=total,
            request_id=request_id,
        )
    )
    session.commit()
    # Push the new wallet figure into the leaderboard channel.
    try:
        await leaderboard.broadcast(session, contest_id, reason="token.debit")
    except Exception as exc:  # noqa: BLE001
        logger.warning("Leaderboard broadcast skipped: %s", exc)
    return reg.remaining_tokens


def _build_payload(req: ChatCompletionRequest) -> dict:
    model = req.model or _settings.ai_default_model

    # Serialize each message preserving optional fields needed for tool calling
    # (assistant.tool_calls, role=="tool".tool_call_id, etc.).
    messages: list[dict] = []
    for m in req.messages:
        msg: dict = {"role": m.role}
        if m.content is not None:
            msg["content"] = m.content
        if m.reasoning_content is not None:
            msg["reasoning_content"] = m.reasoning_content
        if m.tool_calls is not None:
            msg["tool_calls"] = [
                tc.model_dump(exclude_none=True) for tc in m.tool_calls
            ]
        if m.tool_call_id is not None:
            msg["tool_call_id"] = m.tool_call_id
        if m.name is not None:
            msg["name"] = m.name
        messages.append(msg)

    # Anti-cheat: prepend the contest system prompt every time.
    if _settings.ai_system_prompt:
        messages = [{"role": "system", "content": _settings.ai_system_prompt}] + messages

    payload: dict = {"model": model, "messages": messages, "stream": True}
    if req.temperature is not None:
        payload["temperature"] = req.temperature
    if req.max_tokens is not None:
        payload["max_tokens"] = req.max_tokens
    if req.tools is not None:
        payload["tools"] = req.tools
    if req.tool_choice is not None and (
        not isinstance(req.tool_choice, dict) or _supports_forced_tool_choice(model)
    ):
        payload["tool_choice"] = req.tool_choice
    elif req.tool_choice is not None:
        payload["tool_choice"] = "auto"
    # Ask upstream to include usage in the stream when supported (OpenAI-style).
    payload["stream_options"] = {"include_usage": True}
    return payload


def _is_official_deepseek_model(model: str) -> bool:
    return model in {"deepseek-v4-flash", "deepseek-v4-pro"}


def _upstream_base_url(model: str) -> str:
    if _is_official_deepseek_model(model):
        return _settings.deepseek_upstream_base_url
    return _settings.ai_upstream_base_url


def _upstream_api_key(model: str) -> str:
    if _is_official_deepseek_model(model):
        return _settings.deepseek_upstream_api_key
    return _settings.ai_upstream_api_key


def _upstream_headers(model: str) -> dict:
    return {
        "Authorization": f"Bearer {_upstream_api_key(model)}",
        "Content-Type": "application/json",
        "Accept": "text/event-stream",
    }


async def stream_chat(
    *,
    session: Session,
    user: User,
    req: ChatCompletionRequest,
) -> AsyncIterator[bytes]:
    """Generator yielding raw SSE bytes for the FastAPI StreamingResponse.

    Always emits valid SSE — even errors are emitted as a final ``data: {...}``
    chunk so the browser EventSource doesn't simply hang.

    Caller is expected to invoke :func:`precheck` first so that fatal errors
    (e.g. 402 insufficient tokens) come out as proper HTTP responses instead of
    being swallowed inside the streaming body.
    """
    payload = _build_payload(req)
    request_id = f"chatcmpl-{uuid.uuid4().hex[:24]}"

    # Estimate prompt tokens up-front. Will be replaced if upstream returns usage.
    prompt_tokens_estimate = estimate_messages_tokens(payload["messages"], payload["model"])
    completion_tokens_estimate = 0

    upstream_url = _upstream_base_url(payload["model"]).rstrip("/") + "/chat/completions"

    completion_text_parts: list[str] = []
    completion_meter_parts: list[str] = []
    final_prompt_tokens: Optional[int] = None
    final_completion_tokens: Optional[int] = None
    error_payload: Optional[dict] = None

    try:
        async with httpx.AsyncClient(
            timeout=httpx.Timeout(30.0, connect=10.0, read=20.0, write=10.0, pool=10.0)
        ) as client:
            async with client.stream(
                "POST", upstream_url, json=payload, headers=_upstream_headers(payload["model"])
            ) as resp:
                if resp.status_code >= 400:
                    body = await resp.aread()
                    raise GatewayError(
                        502,
                        f"Upstream error {resp.status_code}: {body.decode('utf-8', 'replace')[:300]}",
                    )

                async for raw_line in resp.aiter_lines():
                    if not raw_line:
                        yield b"\n"
                        continue

                    # Hold back upstream [DONE] so we can append the usage
                    # trailer and emit our own terminator at the end.
                    if raw_line.startswith("data:"):
                        data = raw_line[5:].strip()
                        if data == "[DONE]":
                            continue
                        if data:
                            try:
                                chunk = json.loads(data)
                            except json.JSONDecodeError:
                                chunk = None
                            if isinstance(chunk, dict):
                                delta_token_text_parts: list[str] = []
                                for choice in chunk.get("choices", []) or []:
                                    delta = choice.get("delta") or {}
                                    piece = delta.get("content")
                                    if isinstance(piece, str):
                                        completion_text_parts.append(piece)
                                        delta_token_text_parts.append(piece)
                                    reasoning = delta.get("reasoning_content")
                                    if isinstance(reasoning, str):
                                        delta_token_text_parts.append(reasoning)
                                    for tc in delta.get("tool_calls", []) or []:
                                        fn = tc.get("function") if isinstance(tc, dict) else None
                                        if isinstance(fn, dict):
                                            name_piece = fn.get("name")
                                            args_piece = fn.get("arguments")
                                            if isinstance(name_piece, str):
                                                delta_token_text_parts.append(name_piece)
                                            if isinstance(args_piece, str):
                                                delta_token_text_parts.append(args_piece)
                                if delta_token_text_parts:
                                    completion_meter_parts.extend(delta_token_text_parts)
                                    delta_tokens = sum(
                                        estimate_tokens(part, payload["model"])
                                        for part in delta_token_text_parts
                                        if part
                                    )
                                    if delta_tokens > 0:
                                        completion_tokens_estimate += delta_tokens
                                        progress = {
                                            "type": "vibe.usage_delta",
                                            "request_id": request_id,
                                            "model": payload["model"],
                                            "prompt_tokens": int(prompt_tokens_estimate),
                                            "completion_tokens_delta": int(delta_tokens),
                                            "completion_tokens": int(completion_tokens_estimate),
                                            "total_tokens": int(
                                                prompt_tokens_estimate + completion_tokens_estimate
                                            ),
                                            "estimated": True,
                                            "timestamp": datetime.utcnow().isoformat() + "Z",
                                        }
                                        yield (
                                            "event: usage_delta\ndata: "
                                            + json.dumps(progress)
                                            + "\n\n"
                                        ).encode("utf-8")
                                usage = chunk.get("usage")
                                if isinstance(usage, dict):
                                    final_prompt_tokens = int(
                                        usage.get("prompt_tokens", final_prompt_tokens or 0)
                                    )
                                    final_completion_tokens = int(
                                        usage.get("completion_tokens", final_completion_tokens or 0)
                                    )

                    yield (raw_line + "\n").encode("utf-8")

    except GatewayError:
        raise
    except httpx.HTTPError as exc:
        error_payload = {
            "status": 502,
            "error": {"type": "upstream_error", "message": str(exc) or exc.__class__.__name__},
        }
        yield ("event: error\ndata: " + json.dumps(error_payload) + "\n\n").encode("utf-8")
    finally:
        # Settle the bill no matter what (including on partial streams).
        prompt_tokens = final_prompt_tokens or prompt_tokens_estimate
        if final_completion_tokens is None:
            metered_text = "".join(completion_meter_parts or completion_text_parts)
            final_completion_tokens = estimate_tokens(metered_text, payload["model"])
        try:
            new_remaining = await _debit_and_log(
                session=session,
                user_id=user.id or 0,
                contest_id=req.contest_id,
                model=payload["model"],
                prompt_tokens=int(prompt_tokens),
                completion_tokens=int(final_completion_tokens or 0),
                request_id=request_id,
            )
            # Trailer event so the client UI can update wallet without a refetch.
            trailer = {
                "type": "vibe.usage",
                "request_id": request_id,
                "model": payload["model"],
                "prompt_tokens": int(prompt_tokens),
                "completion_tokens": int(final_completion_tokens or 0),
                "remaining_tokens": new_remaining,
                "timestamp": datetime.utcnow().isoformat() + "Z",
            }
            yield ("event: usage\ndata: " + json.dumps(trailer) + "\n\n").encode("utf-8")
        except Exception as exc:  # noqa: BLE001
            logger.exception("Token settlement failed: %s", exc)
            yield (
                "event: error\ndata: "
                + json.dumps({"error": "settlement_failed", "message": str(exc)})
                + "\n\n"
            ).encode("utf-8")

        yield b"data: [DONE]\n\n"


async def non_stream_chat(
    *,
    session: Session,
    user: User,
    req: ChatCompletionRequest,
) -> Tuple[dict, int]:
    """Non-streaming variant — returns (response_json, remaining_tokens)."""
    if req.contest_id is None:
        raise GatewayError(400, "contest_id is required")

    reg = _get_registration(session, user.id or 0, req.contest_id)
    if reg.remaining_tokens <= 0:
        raise GatewayError(402, "Insufficient Tokens for this contest")
    if not _settings.ai_upstream_api_key:
        raise GatewayError(503, "AI upstream not configured (missing API key)")
    if req.model is not None and not _model_allowed(req.model):
        raise GatewayError(400, f"Model '{req.model}' is not in the platform allowlist")

    payload = _build_payload(req)
    payload["stream"] = False
    payload.pop("stream_options", None)
    upstream_url = _upstream_base_url(payload["model"]).rstrip("/") + "/chat/completions"

    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(30.0, connect=10.0)) as client:
            resp = await client.post(upstream_url, json=payload, headers=_upstream_headers(payload["model"]))
            if resp.status_code >= 400:
                raise GatewayError(502, f"Upstream error {resp.status_code}: {resp.text[:300]}")
            result = resp.json()
    except httpx.TimeoutException as exc:
        raise GatewayError(504, "AI upstream timed out") from exc
    except httpx.HTTPError as exc:
        raise GatewayError(502, f"AI upstream request failed: {exc}") from exc

    usage = result.get("usage") or {}
    pt = int(usage.get("prompt_tokens") or estimate_messages_tokens(payload["messages"], payload["model"]))
    ct = int(
        usage.get("completion_tokens")
        or estimate_tokens(
            "".join(
                (c.get("message") or {}).get("content") or ""
                for c in result.get("choices", []) or []
            ),
            payload["model"],
        )
    )
    new_remaining = await _debit_and_log(
        session=session,
        user_id=user.id or 0,
        contest_id=req.contest_id,
        model=payload["model"],
        prompt_tokens=pt,
        completion_tokens=ct,
        request_id=result.get("id") or f"chatcmpl-{uuid.uuid4().hex[:16]}",
    )
    result.setdefault("vibe", {})["remaining_tokens"] = new_remaining
    return result, new_remaining
