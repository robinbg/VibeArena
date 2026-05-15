from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional, Union

from pydantic import BaseModel, ConfigDict, Field


class ChatToolCall(BaseModel):
    """OpenAI-style tool call emitted by the assistant."""

    id: str
    type: Literal["function"] = "function"
    function: Dict[str, Any]  # {"name": "...", "arguments": "<json string>"}


class ChatMessage(BaseModel):
    """Chat message — content is optional for assistant messages that only
    emit tool_calls, and `tool_call_id` is required when role == "tool"."""

    model_config = ConfigDict(extra="allow")

    role: str  # system | user | assistant | tool
    content: Optional[Union[str, List[Dict[str, Any]]]] = None
    reasoning_content: Optional[str] = None
    tool_calls: Optional[List[ChatToolCall]] = None
    tool_call_id: Optional[str] = None
    name: Optional[str] = None


class ChatCompletionRequest(BaseModel):
    """Subset of the OpenAI chat-completions schema we proxy."""

    model: Optional[str] = None
    messages: List[ChatMessage]
    stream: bool = False
    temperature: Optional[float] = Field(default=None, ge=0, le=2)
    max_tokens: Optional[int] = Field(default=None, ge=1, le=16384)
    contest_id: Optional[int] = None  # which contest's wallet to charge
    # OpenAI-compatible tool-calling — pass through to upstream untouched.
    # Used by the IDE agent to expose list/read/write/run tools to the model.
    tools: Optional[List[Dict[str, Any]]] = None
    tool_choice: Optional[Union[str, Dict[str, Any]]] = None
