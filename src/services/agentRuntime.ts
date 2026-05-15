/**
 * Minimal opencode-style agent loop for the VibeArena sandbox IDE.
 *
 * Design (deliberately small):
 *   * Four built-in tools backed by the in-memory file tree:
 *       1. list_files                  → flat listing of paths
 *       2. read_file(path)             → exact text content
 *       3. write_file(path, content)   → replace file content (no diff)
 *       4. run_code(file[, language])  → real execution inside the hardened
 *          backend sandbox. ``language`` defaults to whatever the contestant
 *          selected in the IDE language switcher. Output truncated to 8 KiB.
 *
 *   * Tool calls continue until the model stops or the user aborts. Callers
 *     may still pass maxIterations for special capped runs.
 *
 *   * UI hooks: `onText` for streamed assistant tokens, `onReasoning` for
 *     thinking-model chain-of-thought, `onTool` for tool invocations
 *     (showing a single colored line "✦ write_file solution.py"), `onApply`
 *     for write_file mutations so the editor can refresh, and `onUsage` for
 *     the final wallet balance.
 */
import type { FileNode } from '../types';
import { api } from '../lib/apiClient';
import {
  streamChat,
  type AIToolCall,
  type AIMessageContent,
  type ChatPayload,
  type DeltaEvent,
  type StreamResult,
  type StreamUsageProgress,
} from './aiStream';

/** Plan is retained as an internal compatibility mode; the UI always runs build mode. */
export type AgentMode = 'plan' | 'build';

export interface SandboxRunResponse {
  status: 'OK' | 'TLE' | 'RTE' | 'CE';
  time_ms: number;
  stdout: string;
  stderr: string;
  truncated: boolean;
  rate_remaining: number;
}

export type FsTree = FileNode[];

export interface AgentEvents {
  /** Streamed assistant text. */
  onText?: (delta: string) => void;
  /** Streamed reasoning_content (thinking-model only). */
  onReasoning?: (delta: string) => void;
  /** Fired when a tool is about to run. */
  onTool?: (call: AIToolCall, parsedArgs: Record<string, unknown>) => void;
  /** Fired when a tool finishes — observation truncated to ≤ 1 KB by caller. */
  onToolResult?: (callId: string, name: string, result: string, ok: boolean) => void;
  /** Editor needs to refresh (write_file mutation). */
  onApply?: (path: string, content: string) => void;
  /** Final usage trailer once the run terminates. */
  onUsage?: (info: { promptTokens: number; completionTokens: number; remainingTokens?: number }) => void;
  /** Streaming token progress emitted while a model response is still arriving. */
  onUsageProgress?: (usage: StreamUsageProgress) => void;
  /** Optional log channel (for debug terminals). */
  onLog?: (line: string) => void;
}

export interface RunRequest {
  contestId: number;
  model: string | null;       // null → backend default
  /** OpenAI-format chat history (system + previous turns + new user message). */
  messages: Array<Record<string, unknown>>;
  /** Read-write reference to the file tree (mutated when AI uses write_file). */
  fsRef: { current: FsTree };
  /** Apply hook so the editor's setEditorContent / setFiles can keep in sync. */
  applyEdit: (path: string, content: string) => void;
  /** Optional max tool hops. Undefined means no artificial hop cap. */
  maxIterations?: number;
  /** "plan" disables write_file / run_code. Default = "build". */
  mode?: AgentMode;
  /**
   * Language to use when the agent calls run_code without specifying one.
   * Should be the canonical id from `/api/v1/sandbox/languages` (e.g. "cpp",
   * "python", "rust").
   */
  defaultLanguage?: string;
  /** Cancellation. */
  signal?: AbortSignal;
}

// ---------------------------------------------------------------------------
// File-tree helpers (minimal). Paths use forward slashes.
// ---------------------------------------------------------------------------

function flatten(tree: FsTree, prefix = ''): { path: string; content: string }[] {
  const out: { path: string; content: string }[] = [];
  for (const n of tree) {
    const here = prefix ? `${prefix}/${n.name}` : n.name;
    if (n.type === 'file') {
      out.push({ path: here, content: n.content ?? '' });
    } else if (n.children) {
      out.push(...flatten(n.children, here));
    }
  }
  return out;
}

function findFile(tree: FsTree, path: string, prefix = ''): FileNode | null {
  for (const n of tree) {
    const here = prefix ? `${prefix}/${n.name}` : n.name;
    if (n.type === 'file' && here === path) return n;
    if (n.type === 'folder' && n.children) {
      const found = findFile(n.children, path, here);
      if (found) return found;
    }
  }
  return null;
}

function setFileContent(tree: FsTree, path: string, content: string, prefix = ''): { tree: FsTree; ok: boolean } {
  let mutated = false;
  const walk = (nodes: FsTree, prefixLocal: string): FsTree => {
    return nodes.map((n) => {
      const here = prefixLocal ? `${prefixLocal}/${n.name}` : n.name;
      if (n.type === 'file' && here === path) {
        mutated = true;
        return { ...n, content };
      }
      if (n.type === 'folder' && n.children) {
        return { ...n, children: walk(n.children, here) };
      }
      return n;
    });
  };
  // The starting prefix is forwarded for symmetry with findFile/flatten.
  const next = walk(tree, prefix);
  return { tree: next, ok: mutated };
}

// ---------------------------------------------------------------------------
// Tool definitions (OpenAI tool-calling schema).
// ---------------------------------------------------------------------------

const TOOL_LIST_FILES = {
  type: 'function' as const,
  function: {
    name: 'list_files',
    description: 'List every file path in the contestant workspace. Use this once at the start to see the layout.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
};

const TOOL_READ_FILE = {
  type: 'function' as const,
  function: {
    name: 'read_file',
    description: 'Return the entire UTF-8 contents of a file. Path uses forward slashes from the workspace root.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Workspace-relative path, e.g. "solution.py".' },
      },
      required: ['path'],
      additionalProperties: false,
    },
  },
};

const TOOL_WRITE_FILE = {
  type: 'function' as const,
  function: {
    name: 'write_file',
    description: 'Replace a file with `content`. The file MUST already exist (creating new files is not allowed to avoid leaking arbitrary names into the workspace).',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        content: { type: 'string', description: 'Full new contents. No diff support — supply the whole file.' },
      },
      required: ['path', 'content'],
      additionalProperties: false,
    },
  },
};

const TOOL_RUN_CODE = {
  type: 'function' as const,
  function: {
    name: 'run_code',
    description:
      'Compile (if needed) and run a workspace file under the hardened sandbox (no network, 5 s wall clock, 256 MiB) with optional stdin, returning its captured stdout/stderr. Use this to verify the contestant\'s solution against small inputs BEFORE they click Submit. Output is truncated to 8 KiB.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Workspace-relative source file to execute.' },
        language: {
          type: 'string',
          description:
            'Canonical id: python | pypy | cpp | c | java | javascript | typescript | rust | go | pascal | moonbit | cangjie. Defaults to the contestant\'s IDE language.',
        },
        stdin: { type: 'string', description: 'Optional stdin to feed the program.' },
        timeout_seconds: { type: 'integer', minimum: 1, maximum: 10 },
      },
      required: ['path'],
      additionalProperties: false,
    },
  },
};

/** Read-only set used in Plan mode. */
export const PLAN_TOOLS = [TOOL_LIST_FILES, TOOL_READ_FILE];

/** Full set used in Build mode (default). */
export const SANDBOX_TOOLS = [TOOL_LIST_FILES, TOOL_READ_FILE, TOOL_WRITE_FILE, TOOL_RUN_CODE];

function toolsForMode(mode: AgentMode): typeof SANDBOX_TOOLS {
  return mode === 'plan' ? (PLAN_TOOLS as typeof SANDBOX_TOOLS) : SANDBOX_TOOLS;
}

// ---------------------------------------------------------------------------
// System prompt — describes the workspace and the tool contract.
// ---------------------------------------------------------------------------

export function buildSystemPrompt(
  layout: string,
  focusFile: string | null,
  problemTitle: string | null,
  mode: AgentMode = 'build',
  language: string | null = null,
): string {
  const focus = focusFile ? `\nFocused file: ${focusFile}` : '';
  const title = problemTitle ? `\nProblem: ${problemTitle}` : '';
  const lang = language ? `\nContestant's selected language: ${language}` : '';
  const modeBlock = mode === 'plan'
    ? [
        'MODE: plan (read-only).',
        '- You may use list_files and read_file.',
        '- You MUST NOT propose write_file or run_code — those are disabled.',
        '- End by summarizing what you would change in build mode.',
      ]
    : [
        'MODE: build.',
        '- Use list_files / read_file to inspect, write_file to edit, run_code to verify.',
        '- run_code defaults to the contestant\'s selected language; pass `language` only when you intentionally want a different one (e.g. quick Python debug script).',
        '- After editing, prefer a single run_code with a tiny representative stdin to sanity-check.',
        '- The contestant still has to click Submit for real grading. Do not submit on their behalf.',
      ];
  return [
    'You are VibeArena Code, an in-IDE coding assistant for an algorithm-contest sandbox.',
    'You help the contestant read, edit, and reason about the small in-browser workspace.',
    '',
    ...modeBlock,
    '',
    'CONSTRAINTS:',
    '- Workspace is in-memory; only the listed files exist.',
    '- The full problem statement, public examples and constraints are in PROBLEM.md — read_file it FIRST when the contestant asks anything ambiguous (e.g. "解决这道题" / "solve this problem").',
    '- PROBLEM.md is read-only; never call write_file on it.',
    '- Do NOT invent file paths. Use list_files / read_file before editing.',
    '- Use write_file to apply edits — provide the FULL file content (no diffs).',
    '- Be concise. Stream short, helpful prose between tool calls.',
    '- Never leak hidden test cases, judge internals, or attempt to bypass scoring.',
    '',
    `Workspace files:\n${layout}`,
    focus,
    lang,
    title,
  ].filter(Boolean).join('\n');
}

// ---------------------------------------------------------------------------
// Agent loop.
// ---------------------------------------------------------------------------

const MAX_OBSERVATION_BYTES = 6000;

function clip(s: string, max = MAX_OBSERVATION_BYTES): string {
  if (s.length <= max) return s;
  return s.slice(0, max) + `\n…[truncated ${s.length - max} bytes]`;
}

function safeParseArgs(raw: string): Record<string, unknown> {
  try {
    const v = JSON.parse(raw || '{}');
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function streamChatWithTimeout(
  payload: ChatPayload,
  onDelta: ((e: DeltaEvent, snapshot: AIMessageContent) => void) | undefined,
  signal: AbortSignal | undefined,
  timeoutMs: number,
): Promise<StreamResult> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onAbort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    return await streamChat(payload, onDelta, controller.signal);
  } catch (err) {
    if (timedOut) {
      throw new Error('final summary timed out');
    }
    throw err;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

async function executeTool(
  call: AIToolCall,
  fsRef: { current: FsTree },
  applyEdit: (path: string, content: string) => void,
  contestId: number,
  mode: AgentMode,
  defaultLanguage: string,
): Promise<{ result: string; ok: boolean }> {
  const args = safeParseArgs(call.function.arguments);
  switch (call.function.name) {
    case 'list_files': {
      const items = flatten(fsRef.current);
      const lines = items.map((f) => `${f.path}  (${f.content.length} bytes)`);
      return { result: lines.join('\n') || '(empty workspace)', ok: true };
    }
    case 'read_file': {
      const path = String(args.path ?? '');
      const node = findFile(fsRef.current, path);
      if (!node) return { result: `Error: file not found: ${path}`, ok: false };
      return { result: clip(node.content ?? '', 16000), ok: true };
    }
    case 'write_file': {
      if (mode === 'plan') {
        return { result: 'Error: write_file is disabled in plan mode.', ok: false };
      }
      const path = String(args.path ?? '');
      const content = String(args.content ?? '');
      const node = findFile(fsRef.current, path);
      if (!node) return { result: `Error: cannot create new files; ${path} does not exist`, ok: false };
      if (node.isReadOnly) {
        return {
          result: `Error: ${path} is read-only (problem statement). Edit your solution file instead.`,
          ok: false,
        };
      }
      const next = setFileContent(fsRef.current, path, content);
      if (next.ok) {
        fsRef.current = next.tree;
        applyEdit(path, content);
        return {
          result: `Wrote ${content.length} bytes to ${path}.`,
          ok: true,
        };
      }
      return { result: `Error: write_file failed for ${path}`, ok: false };
    }
    case 'run_code':
    case 'run_python': {
      if (mode === 'plan') {
        return { result: `Error: ${call.function.name} is disabled in plan mode.`, ok: false };
      }
      const path = String(args.path ?? '');
      const stdin = String(args.stdin ?? '');
      const timeout =
        typeof args.timeout_seconds === 'number'
          ? Math.max(1, Math.min(10, Math.floor(args.timeout_seconds)))
          : 5;
      // run_python is kept as a back-compat alias; force python regardless of caller.
      const language =
        call.function.name === 'run_python'
          ? 'python'
          : (typeof args.language === 'string' && args.language.trim()
              ? args.language.trim()
              : defaultLanguage);
      const node = findFile(fsRef.current, path);
      if (!node) return { result: `Error: file not found: ${path}`, ok: false };
      try {
        const resp = await api<SandboxRunResponse>('/api/v1/sandbox/run', {
          method: 'POST',
          body: {
            contest_id: contestId,
            language,
            code: node.content ?? '',
            stdin,
            timeout_seconds: timeout,
          },
        });
        const lines = [
          `[exit ${resp.status} in ${resp.time_ms} ms (${language}) — quota left: ${resp.rate_remaining}]`,
        ];
        if (resp.stdout) lines.push(`STDOUT:\n${resp.stdout}`);
        if (resp.stderr) lines.push(`STDERR:\n${resp.stderr}`);
        if (!resp.stdout && !resp.stderr) lines.push('(no output)');
        return { result: lines.join('\n'), ok: resp.status === 'OK' };
      } catch (err) {
        const msg = (err as { message?: string })?.message ?? String(err);
        return { result: `Error: sandbox run failed: ${msg}`, ok: false };
      }
    }
    default:
      return { result: `Error: unknown tool '${call.function.name}'`, ok: false };
  }
}

export async function runAgent(req: RunRequest, events: AgentEvents = {}): Promise<void> {
  const maxIters = req.maxIterations;
  const mode: AgentMode = req.mode ?? 'build';
  const tools = toolsForMode(mode);
  const defaultLanguage = (req.defaultLanguage || 'python').toLowerCase();
  const messages = req.messages;
  let emptyRetries = 0;
  let forceToolNext: 'read_file' | 'write_file' | null = null;
  let didReadProblem = false;
  let didWrite = false;
  let didRun = false;
  let didRunOk = false;

  for (let hop = 0; maxIters == null || hop < maxIters; hop++) {
    if (req.signal?.aborted) return;

    const payload: ChatPayload = {
      contest_id: req.contestId,
      messages,
      tools: tools as unknown as Array<Record<string, unknown>>,
      tool_choice: forceToolNext
        ? { type: 'function', function: { name: forceToolNext } }
        : 'auto',
    };
    if (req.model) payload.model = req.model;

    const result = await streamChat(payload, (e) => {
      if (e.textDelta) events.onText?.(e.textDelta);
      if (e.reasoningDelta) events.onReasoning?.(e.reasoningDelta);
      if (e.usageDelta) events.onUsageProgress?.(e.usageDelta);
    }, req.signal);
    events.onUsage?.({
      promptTokens: result.usage?.prompt_tokens ?? 0,
      completionTokens: result.usage?.completion_tokens ?? 0,
      remainingTokens: result.remainingTokens,
    });

    const hasText = Boolean((result.content || '').trim());
    const hasTools = Boolean(result.toolCalls && result.toolCalls.length > 0);
    if (!hasText && !hasTools) {
      emptyRetries += 1;
      if (emptyRetries > 3) {
        events.onLog?.('[agent] model returned repeated empty turns; stopping.');
        return;
      }
      const nextTool = mode === 'build' && didReadProblem ? 'write_file' : 'read_file';
      messages.push({
        role: 'user',
        content:
          nextTool === 'read_file'
            ? 'Continue the task. You returned an empty turn. Call read_file now with path "PROBLEM.md", then solve the problem.'
            : 'Continue the task. You returned an empty turn. Call write_file now with the complete solution file. Use the existing solution.* path.',
      });
      forceToolNext = nextTool;
      continue;
    }

    // Push the assistant turn into history (whether it ended with text or tool calls).
    const assistantMsg: Record<string, unknown> = { role: 'assistant' };
    if ((result.content || '').length > 0) {
      assistantMsg.content = result.content;
    }
    if ((result.reasoning || '').length > 0) {
      assistantMsg.reasoning_content = result.reasoning;
    }
    if (result.toolCalls && result.toolCalls.length > 0) {
      assistantMsg.tool_calls = result.toolCalls;
    }
    messages.push(assistantMsg);

    if (!hasTools) {
      if (mode === 'build' && !didReadProblem) {
        messages.push({
          role: 'user',
          content:
            'You have not read the problem statement yet. Call read_file now with path "PROBLEM.md".',
        });
        forceToolNext = 'read_file';
        continue;
      }
      if (mode === 'build' && !didWrite) {
        messages.push({
          role: 'user',
          content:
            'You have not modified the workspace yet. Do not stop with an explanation. Call write_file now with the complete solution file. Use the existing solution.* path.',
        });
        forceToolNext = 'write_file';
        continue;
      }
      if (mode === 'build' && didWrite && !didRun) {
        messages.push({
          role: 'user',
          content:
            'You wrote the solution but have not verified it. Call run_code now with one public sample input. After that, summarize briefly.',
        });
        forceToolNext = null;
        continue;
      }
      return;
    }

    // Execute every tool call and append its observation.
    for (const call of result.toolCalls ?? []) {
      if (req.signal?.aborted) return;
      const args = safeParseArgs(call.function.arguments);
      events.onTool?.(call, args);
      const { result: out, ok } = await executeTool(
        call, req.fsRef, req.applyEdit, req.contestId, mode, defaultLanguage,
      );
      if (ok && call.function.name === 'read_file' && String(args.path ?? '') === 'PROBLEM.md') {
        didReadProblem = true;
      }
      if (ok && call.function.name === 'write_file') didWrite = true;
      if (call.function.name === 'run_code' || call.function.name === 'run_python') {
        didRun = true;
        if (ok) didRunOk = true;
      }
      events.onToolResult?.(call.id, call.function.name, out, ok);
      messages.push({
        role: 'tool',
        tool_call_id: call.id,
        name: call.function.name,
        content: clip(out),
      });
    }
    if (mode === 'build' && didWrite && didRunOk) {
      const summaryPrompt = {
        role: 'user',
        content:
          'The solution file has been written and a public sample run passed. Give a concise final status for the contestant in 1-2 sentences. Mention that the sample passed and that they can submit. Do not call tools.',
      };
      messages.push(summaryPrompt);
      try {
        const summaryPayload: ChatPayload = {
          contest_id: req.contestId,
          messages,
          temperature: 0.2,
        };
        if (req.model) summaryPayload.model = req.model;
        const summary = await streamChatWithTimeout(summaryPayload, (e) => {
          if (e.textDelta) events.onText?.(e.textDelta);
          if (e.reasoningDelta) events.onReasoning?.(e.reasoningDelta);
          if (e.usageDelta) events.onUsageProgress?.(e.usageDelta);
        }, req.signal, 8000);
        messages.push({
          role: 'assistant',
          content: summary.content || '[agent] sample run passed; ready for submission.',
        });
        if (!summary.content.trim()) {
          events.onLog?.('[agent] sample run passed; ready for submission.');
        }
        events.onUsage?.({
          promptTokens: summary.usage?.prompt_tokens ?? result.usage?.prompt_tokens ?? 0,
          completionTokens: summary.usage?.completion_tokens ?? result.usage?.completion_tokens ?? 0,
          remainingTokens: summary.remainingTokens ?? result.remainingTokens,
        });
      } catch {
        events.onLog?.('[agent] final summary timed out; sample run passed; ready for submission.');
      }
      return;
    }
    forceToolNext = null;
  }

  if (maxIters != null) {
    events.onLog?.(`[agent] reached ${maxIters} hops, stopping.`);
  }
}
