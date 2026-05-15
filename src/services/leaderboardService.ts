/**
 * Leaderboard data + live updates.
 *
 *   - `fetchLeaderboard(contestId)` returns the latest snapshot via REST.
 *   - `subscribeLeaderboard(contestId, onSnapshot)` opens a WebSocket
 *     connection that streams every leaderboard mutation. The first
 *     message is always a `leaderboard.snapshot` so the UI can render
 *     immediately without waiting on the REST round-trip.
 *
 * Reconnect strategy: simple exponential backoff capped at 15 s. Heartbeat
 * pings from the server are ignored (they only exist to keep the socket
 * alive through proxies).
 */
import { api, API_BASE_URL } from '../lib/apiClient';

export interface BackendLeaderboardEntry {
  rank: number;
  user_id: number;
  username: string;
  score: number;
  problems_solved: number;
  remaining_tokens: number;
  last_submission_at: string | null;
}

export interface BackendLeaderboardSnapshot {
  contest_id: number;
  entries: BackendLeaderboardEntry[];
  updated_at: string;
}

export async function fetchLeaderboard(
  contestId: number,
): Promise<BackendLeaderboardSnapshot> {
  return api<BackendLeaderboardSnapshot>(
    `/api/v1/contests/${contestId}/leaderboard`,
    { anonymous: true },
  );
}

export interface SubscribeHandle {
  /** Closes the WebSocket and stops any pending reconnects. */
  close: () => void;
}

/**
 * Build the full ws:// or wss:// URL for the leaderboard channel. We honour
 * `VITE_API_BASE_URL` if set (for prod-like dev setups behind a tunnel),
 * otherwise default to same-origin so the Vite dev proxy / production
 * reverse-proxy can route us.
 */
function leaderboardSocketUrl(contestId: number): string {
  const path = `/api/v1/ws/leaderboard/${contestId}`;
  if (API_BASE_URL && API_BASE_URL.startsWith('http')) {
    return API_BASE_URL.replace(/^http/, 'ws') + path;
  }
  // Same-origin: derive from window.location.
  if (typeof window !== 'undefined') {
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    return `${proto}://${window.location.host}${path}`;
  }
  // SSR fallback (shouldn't happen for this app).
  return `ws://localhost${path}`;
}

export function subscribeLeaderboard(
  contestId: number,
  onSnapshot: (snap: BackendLeaderboardSnapshot) => void,
  onError?: (msg: string) => void,
): SubscribeHandle {
  let ws: WebSocket | null = null;
  let backoffMs = 1000;
  let closed = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  const open = () => {
    if (closed) return;
    try {
      ws = new WebSocket(leaderboardSocketUrl(contestId));
    } catch (e) {
      onError?.(`ws construct failed: ${(e as Error).message}`);
      scheduleReconnect();
      return;
    }
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg?.type === 'leaderboard.snapshot' || msg?.type === 'leaderboard.update') {
          if (msg.data) onSnapshot(msg.data as BackendLeaderboardSnapshot);
        } else if (msg?.type === 'error') {
          onError?.(String(msg.message ?? 'unknown ws error'));
        }
        // ignore pings + unknown shapes
      } catch {
        /* malformed line — ignore */
      }
    };
    ws.onopen = () => { backoffMs = 1000; };
    ws.onclose = () => {
      ws = null;
      scheduleReconnect();
    };
    ws.onerror = () => {
      // Browsers often fire a generic, detail-free error during transient
      // reconnects even when REST data and the next socket are healthy. Let
      // onclose drive reconnection; only server-sent error messages surface.
    };
  };

  const scheduleReconnect = () => {
    if (closed) return;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(() => {
      backoffMs = Math.min(backoffMs * 2, 15_000);
      open();
    }, backoffMs);
  };

  open();

  return {
    close: () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      try { ws?.close(); } catch { /* ignore */ }
    },
  };
}
