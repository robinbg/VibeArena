/**
 * Wraps the FastAPI submission flow:
 *   1. POST /api/v1/submissions  → returns a `Pending` submission row.
 *   2. The backend judges in a BackgroundTask (sandbox.judge / service_judge /
 *      optimization_judge / ml_judge) and persists the verdict.
 *   3. We poll GET /api/v1/submissions/{id} every second until the status
 *      reaches a terminal value or `timeoutMs` elapses.
 *
 * Verdict vocabulary (matches backend JudgeReport.status):
 *   - AC   accepted, full pass
 *   - WA   wrong answer (or partial-credit short of full pts)
 *   - TLE  timed out at least once
 *   - RTE  runtime error / sandbox error
 *   - CE   compile / config error (also "Pending" → "Running" before terminal)
 *   - INVALID — optimization judge couldn't validate any instance
 *
 * The poll callback fires on every status change so the UI can render the
 * "Pending → Running → AC" arc with each test-case bullet as it lands.
 */
import { api } from '../lib/apiClient';

export type SubmissionStatus =
  | 'Pending'
  | 'Running'
  | 'AC'
  | 'WA'
  | 'TLE'
  | 'RTE'
  | 'CE'
  | 'INVALID';

const TERMINAL: ReadonlySet<SubmissionStatus> = new Set([
  'AC', 'WA', 'TLE', 'RTE', 'CE', 'INVALID',
]);

export interface SubmissionMetricsCase {
  status: string;
  passed: boolean;
  time_ms?: number;
}

export interface SubmissionMetrics {
  cases?: SubmissionMetricsCase[];
  // Optimization / HTTP / ML judges stash their own metric payloads here.
  [k: string]: unknown;
}

export interface Submission {
  id: number;
  user_id: number;
  contest_id: number;
  problem_id: number;
  language: string;
  status: SubmissionStatus;
  score: number;
  test_cases_passed: number;
  test_cases_total: number;
  time_ms: number | null;
  memory_kb: number | null;
  error_message: string | null;
  metrics: SubmissionMetrics;
  code: string;
  files: Record<string, string> | null;
  submitted_at: string;
  judged_at: string | null;
}

export interface SubmitPayload {
  problem_id: number;
  language: string;
  /** stdin_stdout / optimization / ml_classification problems take `code`. */
  code?: string;
  /** tcp_service / http_service problems take a {path: contents} bundle. */
  files?: Record<string, string>;
}

export async function submitSolution(payload: SubmitPayload): Promise<Submission> {
  return api<Submission>('/api/v1/submissions', { method: 'POST', body: payload });
}

export async function getSubmission(id: number): Promise<Submission> {
  return api<Submission>(`/api/v1/submissions/${id}`);
}

export async function listSubmissions(params: {
  contest_id?: number;
  limit?: number;
} = {}): Promise<Submission[]> {
  const q = new URLSearchParams();
  if (params.contest_id != null) q.set('contest_id', String(params.contest_id));
  if (params.limit != null) q.set('limit', String(params.limit));
  const suffix = q.toString() ? `?${q.toString()}` : '';
  return api<Submission[]>(`/api/v1/submissions${suffix}`);
}

export interface PollOptions {
  intervalMs?: number;       // default 1000
  timeoutMs?: number;        // default 60_000
  signal?: AbortSignal;
}

/**
 * Poll a submission until it reaches a terminal status. `onUpdate` fires for
 * every change (including the very first observation), so the caller can
 * draw a streaming verdict in the terminal.
 */
export async function pollSubmission(
  id: number,
  onUpdate: (s: Submission) => void,
  opts: PollOptions = {},
): Promise<Submission> {
  const interval = opts.intervalMs ?? 1000;
  const timeout = opts.timeoutMs ?? 60_000;
  const start = Date.now();
  let last: Submission | null = null;

  while (true) {
    if (opts.signal?.aborted) throw new Error('aborted');
    let current: Submission;
    try {
      current = await getSubmission(id);
    } catch (e) {
      // 404 right after create can happen on flaky pollers; treat as transient.
      await sleep(interval, opts.signal);
      if (Date.now() - start > timeout) throw e;
      continue;
    }
    const changed =
      !last ||
      last.status !== current.status ||
      last.score !== current.score ||
      last.test_cases_passed !== current.test_cases_passed;
    if (changed) onUpdate(current);
    last = current;
    if (TERMINAL.has(current.status)) return current;
    if (Date.now() - start > timeout) {
      throw new Error(`poll timeout after ${timeout} ms (last status: ${current.status})`);
    }
    await sleep(interval, opts.signal);
  }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error('aborted'));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(new Error('aborted'));
    }, { once: true });
  });
}
