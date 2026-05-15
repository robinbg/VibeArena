/**
 * Streaming client for the VibeArena AI gateway.
 *
 * The gateway speaks OpenAI-compatible SSE:
 *   - Each chunk is a `data: {...}` line with a delta partial.
 *   - The platform appends a final `event: usage\ndata: {...}` chunk before
 *     closing the stream, which carries the actual prompt/completion token
 *     counts and the remaining wallet balance.
 *
 * This module hides the SSE plumbing and incrementally rebuilds:
 *   * `text`              — concatenated assistant text (no thinking content)
 *   * `reasoning`         — concatenated reasoning_content if any (thinking
 *                           models emit hidden chain-of-thought here)
 *   * `toolCalls`         — accumulated OpenAI tool call objects, indexed by
 *                           the partial `index` field so multi-call streams
 *                           rebuild correctly
 *   * `usage`             — final usage block (prompt_tokens, completion_tokens)
 *   * `vibe.remaining_tokens` — wallet balance after the call
 *
 * Callers pass `onDelta` for incremental UI updates and await the promise to
 * obtain the final assembled response.
 */
import { getToken, API_BASE_URL } from '../lib/apiClient';

export interface AIToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export interface AIMessageContent {
  role: 'assistant';
  content: string;
  reasoning?: string;
  toolCalls?: AIToolCall[];
}

export interface StreamUsage {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
}

export interface StreamUsageProgress extends StreamUsage {
  completion_tokens_delta?: number;
  estimated?: boolean;
  remaining_tokens?: number;
}

export interface StreamResult extends AIMessageContent {
  finishReason: string | null;
  usage?: StreamUsage;
  /** Wallet balance after this turn, surfaced from our gateway's trailer. */
  remainingTokens?: number;
}

export interface ChatPayload {
  contest_id: number;
  model?: string;
  messages: Array<Record<string, unknown>>;
  tools?: Array<Record<string, unknown>>;
  tool_choice?: string | Record<string, unknown>;
  temperature?: number;
  max_tokens?: number;
}

export interface DeltaEvent {
  /** New text appended in this chunk (assistant content). */
  textDelta?: string;
  /** New reasoning_content appended in this chunk. */
  reasoningDelta?: string;
  /** Snapshot of in-progress tool calls (cumulative). */
  toolCalls?: AIToolCall[];
  /** Streaming token accounting emitted by the VibeArena gateway. */
  usageDelta?: StreamUsageProgress;
}

/**
 * Strip provider-specific tool-call sentinel tokens from content deltas. We
 * also drop a trailing run of empty whitespace to avoid showing two blank
 * lines whenever the sentinel was the last thing on a line.
 */
const TOOL_SENTINEL_RE = /<\|?[｜｜]?(?:DSML|tool_call|TOOL_CALL|im_start|im_end)[｜｜]?\|?[^>\n]*>?/gi;

function stripToolSentinels(s: string): string {
  let out = s.replace(TOOL_SENTINEL_RE, '');
  // Collapse any 3+ consecutive newlines we may have just introduced.
  out = out.replace(/\n{3,}/g, '\n\n');
  return out;
}

export class StreamError extends Error {
  status: number;
  detail: unknown;
  constructor(status: number, detail: unknown, message?: string) {
    super(message ?? (typeof detail === 'string' ? detail : `Stream failed (${status})`));
    this.name = 'StreamError';
    this.status = status;
    this.detail = detail;
  }
}

function errorMessageFromDetail(detail: unknown, fallback: string): string {
  if (typeof detail === 'string') return detail;
  if (detail && typeof detail === 'object') {
    const obj = detail as Record<string, unknown>;
    if (typeof obj.detail === 'string') return obj.detail;
    if (typeof obj.message === 'string') return obj.message;
    if (obj.error) return errorMessageFromDetail(obj.error, fallback);
  }
  return fallback;
}

/**
 * Stream a chat completion request and incrementally rebuild the response.
 * Always sets stream=true on the wire — non-streaming callers should use the
 * regular `api()` helper.
 */
export async function streamChat(
  payload: ChatPayload,
  onDelta?: (e: DeltaEvent, snapshot: AIMessageContent) => void,
  signal?: AbortSignal
): Promise<StreamResult> {
  const body = JSON.stringify({ ...payload, stream: true });
  const url = `${API_BASE_URL}/api/v1/ai/chat/completions`;
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(url, { method: 'POST', headers, body, signal });
  } catch (err) {
    // Some browser/proxy combinations can fail streaming fetches with only
    // "Failed to fetch" even though ordinary JSON POSTs still work. Retry
    // once without streaming so the IDE can still receive and apply code.
    if (!signal?.aborted) {
      return nonStreamingFallback(payload, headers, onDelta, signal, err);
    }
    throw err;
  }
  if (!res.ok) {
    let detail: unknown;
    const text = await res.text().catch(() => '');
    try { detail = text ? JSON.parse(text) : undefined; } catch { detail = text; }
    const msg = errorMessageFromDetail(detail, `HTTP ${res.status}`);
    throw new StreamError(res.status, detail, msg);
  }
  if (!res.body) throw new StreamError(0, null, 'Stream body missing');

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  const state: StreamResult = {
    role: 'assistant',
    content: '',
    reasoning: '',
    toolCalls: undefined,
    finishReason: null,
  };
  const toolCallIdx = new Map<number, AIToolCall>();
  let currentEvent: string | null = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    // Split on blank line — SSE events are separated by `\n\n`.
    let blank: number;
    while ((blank = buffer.indexOf('\n\n')) !== -1) {
      const raw = buffer.slice(0, blank);
      buffer = buffer.slice(blank + 2);
      processEvent(raw);
    }
  }

  // Drain any trailing event without a final `\n\n`.
  if (buffer.trim()) processEvent(buffer);

  // Materialise tool calls map into array.
  if (toolCallIdx.size > 0) {
    state.toolCalls = Array.from(toolCallIdx.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, v]) => v);
  }
  if (state.reasoning === '') delete state.reasoning;
  return state;

  function processEvent(raw: string) {
    currentEvent = null;
    let dataLine = '';
    for (const line of raw.split('\n')) {
      const trimmed = line.replace(/^\s+/, '');
      if (!trimmed || trimmed.startsWith(':')) continue;
      if (trimmed.startsWith('event:')) {
        currentEvent = trimmed.slice(6).trim();
      } else if (trimmed.startsWith('data:')) {
        dataLine = (dataLine ? dataLine + '\n' : '') + trimmed.slice(5).trim();
      }
    }
    if (!dataLine) return;
    if (currentEvent === 'usage') {
      try {
        const usage = JSON.parse(dataLine);
        if (usage && typeof usage === 'object') {
          if (typeof usage.prompt_tokens === 'number') {
            state.usage = {
              prompt_tokens: usage.prompt_tokens,
              completion_tokens: usage.completion_tokens ?? 0,
              total_tokens: usage.total_tokens ?? 0,
            };
          }
          if (typeof usage.remaining_tokens === 'number') {
            state.remainingTokens = usage.remaining_tokens;
          }
          if (onDelta && state.usage) {
            onDelta({
              usageDelta: {
                ...state.usage,
                remaining_tokens: state.remainingTokens,
                estimated: false,
              },
            }, {
              role: 'assistant',
              content: state.content,
              reasoning: state.reasoning,
              toolCalls: state.toolCalls,
            });
          }
        }
      } catch { /* ignore */ }
      return;
    }
    if (currentEvent === 'usage_delta') {
      try {
        const usage = JSON.parse(dataLine);
        if (usage && typeof usage === 'object' && typeof usage.prompt_tokens === 'number') {
          const progress: StreamUsageProgress = {
            prompt_tokens: usage.prompt_tokens,
            completion_tokens: usage.completion_tokens ?? 0,
            total_tokens: usage.total_tokens ?? 0,
            completion_tokens_delta: usage.completion_tokens_delta,
            estimated: usage.estimated !== false,
            remaining_tokens: typeof usage.remaining_tokens === 'number'
              ? usage.remaining_tokens
              : undefined,
          };
          if (onDelta) {
            onDelta({ usageDelta: progress }, {
              role: 'assistant',
              content: state.content,
              reasoning: state.reasoning,
              toolCalls: state.toolCalls,
            });
          }
        }
      } catch { /* ignore */ }
      return;
    }
    if (currentEvent === 'error') {
      let parsed: unknown = dataLine;
      try { parsed = JSON.parse(dataLine); } catch { /* ignore */ }
      const status = (parsed && typeof parsed === 'object' && 'status' in parsed)
        ? Number((parsed as { status: number }).status) : 502;
      const detail = errorMessageFromDetail(parsed, 'AI upstream error');
      throw new StreamError(status, parsed, detail);
    }

    if (dataLine === '[DONE]') return;

    let json: any;
    try { json = JSON.parse(dataLine); } catch { return; }
    if (json?.error) {
      const status = typeof json.error.status === 'number' ? json.error.status : 502;
      const message = errorMessageFromDetail(json.error, 'AI upstream error');
      throw new StreamError(status, json.error, message);
    }
    const choices = json?.choices;
    if (!Array.isArray(choices) || choices.length === 0) {
      // Some providers emit a usage-only chunk (no choices) — record it.
      if (json?.usage) {
        state.usage = {
          prompt_tokens: json.usage.prompt_tokens ?? 0,
          completion_tokens: json.usage.completion_tokens ?? 0,
          total_tokens: json.usage.total_tokens ?? 0,
        };
      }
      return;
    }
    const choice = choices[0];
    const delta = choice?.delta ?? choice?.message ?? {};
    const event: DeltaEvent = {};

    if (typeof delta.content === 'string' && delta.content.length > 0) {
      // Some upstreams (DeepSeek/Qwen) leak internal tool-call sentinel
      // tokens into the content channel right before they emit `tool_calls`.
      // Strip them so the IDE terminal doesn't show garbage like
      // `<｜DSML｜tool_calls`.
      const cleaned = stripToolSentinels(delta.content);
      if (cleaned) {
        state.content += cleaned;
        event.textDelta = cleaned;
      }
    }
    if (typeof delta.reasoning_content === 'string' && delta.reasoning_content.length > 0) {
      state.reasoning = (state.reasoning ?? '') + delta.reasoning_content;
      event.reasoningDelta = delta.reasoning_content;
    }
    if (Array.isArray(delta.tool_calls)) {
      for (const partial of delta.tool_calls) {
        const idx: number = typeof partial.index === 'number' ? partial.index : 0;
        const cur = toolCallIdx.get(idx) ?? {
          id: '', type: 'function' as const, function: { name: '', arguments: '' },
        };
        if (typeof partial.id === 'string' && partial.id) cur.id = partial.id;
        if (partial.function) {
          if (typeof partial.function.name === 'string' && partial.function.name) {
            cur.function.name = partial.function.name;
          }
          if (typeof partial.function.arguments === 'string') {
            cur.function.arguments += partial.function.arguments;
          }
        }
        toolCallIdx.set(idx, cur);
      }
      event.toolCalls = Array.from(toolCallIdx.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([, v]) => v);
    }
    if (typeof choice.finish_reason === 'string') {
      state.finishReason = choice.finish_reason;
    }
    if (json?.usage && typeof json.usage.prompt_tokens === 'number') {
      state.usage = {
        prompt_tokens: json.usage.prompt_tokens,
        completion_tokens: json.usage.completion_tokens ?? 0,
        total_tokens: json.usage.total_tokens ?? 0,
      };
    }

    if (onDelta && (event.textDelta || event.reasoningDelta || event.toolCalls)) {
      onDelta(event, {
        role: 'assistant',
        content: state.content,
        reasoning: state.reasoning,
        toolCalls: event.toolCalls,
      });
    }
  }
}

async function nonStreamingFallback(
  payload: ChatPayload,
  headers: Record<string, string>,
  onDelta?: (e: DeltaEvent, snapshot: AIMessageContent) => void,
  signal?: AbortSignal,
  originalError?: unknown,
): Promise<StreamResult> {
  const url = `${API_BASE_URL}/api/v1/ai/chat/completions`;
  const body = JSON.stringify({ ...payload, stream: false });
  let res: Response;
  try {
    res = await fetch(url, { method: 'POST', headers, body, signal });
  } catch {
    throw new StreamError(
      0,
      originalError,
      originalError instanceof Error ? originalError.message : 'Failed to fetch',
    );
  }
  if (!res.ok) {
    let detail: unknown;
    const text = await res.text().catch(() => '');
    try { detail = text ? JSON.parse(text) : undefined; } catch { detail = text; }
    const msg = errorMessageFromDetail(detail, `HTTP ${res.status}`);
    throw new StreamError(res.status, detail, msg);
  }

  const json = await res.json();
  const choice = Array.isArray(json?.choices) ? json.choices[0] : null;
  const message = choice?.message ?? {};
  const content = typeof message.content === 'string' ? stripToolSentinels(message.content) : '';
  const result: StreamResult = {
    role: 'assistant',
    content,
    reasoning: typeof message.reasoning_content === 'string' ? message.reasoning_content : undefined,
    toolCalls: Array.isArray(message.tool_calls) ? message.tool_calls : undefined,
    finishReason: typeof choice?.finish_reason === 'string' ? choice.finish_reason : null,
    usage: json?.usage
      ? {
          prompt_tokens: json.usage.prompt_tokens ?? 0,
          completion_tokens: json.usage.completion_tokens ?? 0,
          total_tokens: json.usage.total_tokens ?? 0,
        }
      : undefined,
    remainingTokens: typeof json?.vibe?.remaining_tokens === 'number'
      ? json.vibe.remaining_tokens
      : undefined,
  };
  if (content) {
    onDelta?.({ textDelta: content }, {
      role: 'assistant',
      content,
      reasoning: result.reasoning,
      toolCalls: result.toolCalls,
    });
  }
  return result;
}
