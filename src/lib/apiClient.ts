/**
 * Thin fetch wrapper for the VibeArena FastAPI backend.
 *
 * Responsibilities:
 *   - persist the JWT in localStorage
 *   - attach `Authorization: Bearer ...` automatically
 *   - normalise error bodies into a single `ApiError` shape
 *   - report whether the backend looks configured (so the UI can fall back
 *     to mock / Supabase modes when the server isn't reachable)
 */

const TOKEN_KEY = 'vibearena_token';

// In dev we rely on Vite's proxy to forward `/api/*` to the FastAPI backend
// on 127.0.0.1:8000 (see vite.config.ts). In prod the same path is expected
// to be served from a reverse proxy on the same origin. To override, set
// VITE_API_BASE_URL to an explicit absolute URL.
const RAW_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

export const API_BASE_URL = RAW_BASE_URL.replace(/\/+$/, '');

export class ApiError extends Error {
  status: number;
  detail: unknown;

  constructor(status: number, detail: unknown, message?: string) {
    super(
      message ??
        (typeof detail === 'string'
          ? detail
          : detail && typeof detail === 'object' && 'detail' in detail
            ? String((detail as { detail: unknown }).detail)
            : `Request failed (${status})`)
    );
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    /* no-op for SSR / locked storage */
  }
}

export function isApiConfigured(): boolean {
  // Empty string is fine — that means same-origin (proxied or behind a
  // reverse proxy in production). The API is only "not configured" if the
  // user explicitly sets VITE_API_BASE_URL to something non-string.
  return true;
}

interface ApiRequestOptions extends Omit<RequestInit, 'body' | 'headers'> {
  body?: unknown;
  headers?: Record<string, string>;
  /** If true, omit the Authorization header even when a token is present. */
  anonymous?: boolean;
  /** Auto-parse JSON. Set false when streaming. Defaults to true. */
  parseJson?: boolean;
}

async function parseError(res: Response): Promise<ApiError> {
  let detail: unknown;
  const text = await res.text().catch(() => '');
  try {
    detail = text ? JSON.parse(text) : undefined;
  } catch {
    detail = text || res.statusText;
  }
  // FastAPI uses { detail: "..." } shape; surface that as the message.
  let message: string | undefined;
  if (detail && typeof detail === 'object' && 'detail' in detail) {
    const d = (detail as { detail: unknown }).detail;
    message = typeof d === 'string' ? d : JSON.stringify(d);
  }
  return new ApiError(res.status, detail, message);
}

export async function api<T = unknown>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const url = path.startsWith('http')
    ? path
    : `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;

  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(options.headers ?? {}),
  };

  if (!options.anonymous) {
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  let body: BodyInit | undefined;
  if (options.body !== undefined && options.body !== null) {
    if (
      typeof options.body === 'string' ||
      options.body instanceof FormData ||
      options.body instanceof Blob
    ) {
      body = options.body;
    } else {
      headers['Content-Type'] = headers['Content-Type'] ?? 'application/json';
      body = JSON.stringify(options.body);
    }
  }

  const res = await fetch(url, {
    ...options,
    headers,
    body,
  });

  if (!res.ok) {
    if (res.status === 401) {
      // Stale token — drop it so the next request is anonymous.
      setToken(null);
    }
    throw await parseError(res);
  }

  if (options.parseJson === false || res.status === 204) {
    return undefined as T;
  }

  // Empty bodies are common (e.g. 200 with no body); guard.
  const text = await res.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

/** Quick health probe; returns false on any failure (network / non-200). */
export async function isApiAlive(timeoutMs = 1500): Promise<boolean> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE_URL}/api/v1/health`, {
      signal: ctrl.signal,
      headers: { Accept: 'application/json' },
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
