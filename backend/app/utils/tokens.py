"""Token counting helpers.

Real-world: most modern OpenAI-compatible APIs (DeepSeek, Moonshot, etc.)
return an authoritative ``usage`` block in the final SSE chunk. We trust that
when present, and otherwise fall back to a tiktoken estimate.
"""
from __future__ import annotations

from functools import lru_cache
from typing import Iterable


@lru_cache(maxsize=4)
def _encoder(model_hint: str = "gpt-3.5-turbo"):
    try:
        import tiktoken

        try:
            return tiktoken.encoding_for_model(model_hint)
        except Exception:  # noqa: BLE001
            return tiktoken.get_encoding("cl100k_base")
    except Exception:  # noqa: BLE001
        return None


def estimate_tokens(text: str, model_hint: str = "gpt-3.5-turbo") -> int:
    enc = _encoder(model_hint)
    if enc is None:
        # Rough heuristic: ~4 chars per token for English/code mix.
        return max(1, len(text) // 4)
    return len(enc.encode(text))


def estimate_messages_tokens(
    messages: Iterable[dict], model_hint: str = "gpt-3.5-turbo"
) -> int:
    total = 0
    count = 0
    for m in messages:
        count += 1
        getter = (lambda k: m.get(k)) if isinstance(m, dict) else (lambda k: getattr(m, k, None))
        content = getter("content")
        if isinstance(content, list):
            # Multi-modal / array content — flatten text parts.
            content = " ".join(
                str(p.get("text", "")) for p in content if isinstance(p, dict)
            )
        total += estimate_tokens(str(content or ""), model_hint=model_hint)
        # Tool calls also consume tokens — encode the JSON arguments roughly.
        tool_calls = getter("tool_calls")
        if isinstance(tool_calls, list):
            for tc in tool_calls:
                fn = tc.get("function") if isinstance(tc, dict) else getattr(tc, "function", None)
                if isinstance(fn, dict):
                    total += estimate_tokens(str(fn.get("arguments", "") or ""), model_hint=model_hint)
                    total += estimate_tokens(str(fn.get("name", "") or ""), model_hint=model_hint)
    # OpenAI per-message overhead approximation
    total += 4 * count
    return total
