"""Curated allowlist of upstream models exposed to contestants.

Only models in this catalog can be requested via the platform AI gateway.
This protects the per-contest token wallet — without an allowlist a malicious
client could specify an absurdly priced model and drain the budget in one call.

The catalog is also surfaced via ``GET /api/v1/ai/models`` so the frontend can
render a model selector with friendly labels and hints (e.g. "thinking" tag
for reasoning models, free / paid tier badge).

Populating:
  * ``id``        — upstream model id (must match SiliconFlow's `/v1/models`).
  * ``family``    — vendor family for grouping in the UI.
  * ``label``     — human-readable name shown in the dropdown.
  * ``reasoning`` — True if the model emits chain-of-thought; consumes 5-30×
                    more completion tokens. Surface a warning in the UI.
  * ``tier``      — "free" if the upstream provider doesn't bill per token on
                    its base tier; "paid" otherwise. Informational only.
  * ``description``— one-line tagline for the selector.
"""
from __future__ import annotations

from typing import List, TypedDict


class ModelInfo(TypedDict):
    id: str
    family: str
    label: str
    reasoning: bool
    tier: str
    description: str


MODEL_CATALOG: List[ModelInfo] = [
    {
        "id": "deepseek-v4-flash",
        "family": "deepseek",
        "label": "DeepSeek V4 Flash",
        "reasoning": True,
        "tier": "paid",
        "description": "Official DeepSeek API. Fast default coding assistant; supports tools with auto tool choice.",
    },
    {
        "id": "deepseek-v4-pro",
        "family": "deepseek",
        "label": "DeepSeek V4 Pro · Higher quota cost",
        "reasoning": True,
        "tier": "paid",
        "description": "Official DeepSeek API. Stronger model; charged at a higher VibeArena quota rate than Flash.",
    },
    {
        "id": "MiniMaxAI/MiniMax-M2.5",
        "family": "minimax",
        "label": "MiniMax M2.5",
        "reasoning": False,
        "tier": "paid",
        "description": "MiniMax flagship — strong on long context and structured output.",
    },
    {
        "id": "stepfun-ai/Step-3.5-Flash",
        "family": "stepfun",
        "label": "Step 3.5 Flash · Thinking",
        "reasoning": True,
        "tier": "paid",
        "description": "Reasoning model with hidden chain-of-thought. ~10× completion tokens.",
    },
    {
        "id": "Qwen/Qwen3.6-35B-A3B",
        "family": "qwen",
        "label": "Qwen 3.6 35B A3B · Thinking",
        "reasoning": True,
        "tier": "paid",
        "description": "Mixture-of-experts Qwen with thinking. Strong on math / algorithms.",
    },
    {
        "id": "Pro/zai-org/GLM-5.1",
        "family": "glm",
        "label": "GLM 5.1 Pro · Thinking",
        "reasoning": True,
        "tier": "paid",
        "description": "ZhipuAI GLM-5.1 with explicit reasoning. Solid bilingual reasoner.",
    },
    {
        "id": "Pro/moonshotai/Kimi-K2.6",
        "family": "kimi",
        "label": "Kimi K2.6 Pro · Thinking",
        "reasoning": True,
        "tier": "paid",
        "description": "Moonshot Kimi K2.6 with reasoning. Very long context window.",
    },
]


# Fast O(1) membership check for the gateway.
_ALLOWED_IDS = frozenset(m["id"] for m in MODEL_CATALOG)
_BILLING_MULTIPLIERS = {
    "deepseek-v4-pro": 4,
}


def is_allowed(model_id: str | None) -> bool:
    """True iff the given model id is in the curated catalog."""
    return bool(model_id) and model_id in _ALLOWED_IDS


def list_models() -> List[ModelInfo]:
    """Return a copy of the catalog (safe to JSON-serialize)."""
    return [dict(m) for m in MODEL_CATALOG]  # type: ignore[misc]


def billing_multiplier(model_id: str | None) -> int:
    return _BILLING_MULTIPLIERS.get(model_id or "", 1)


def supports_forced_tool_choice(model_id: str | None) -> bool:
    # Official DeepSeek v4 models reject OpenAI's forced function tool_choice,
    # but they do support tools with tool_choice="auto".
    return model_id not in {"deepseek-v4-flash", "deepseek-v4-pro"}
