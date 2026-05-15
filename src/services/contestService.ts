/**
 * Adapter between the backend `/api/v1/contests` shape (FastAPI) and the
 * richer `Contest` shape the React UI was designed against. The UI expects
 * fields the backend doesn't carry directly (category, difficulty, tags,
 * scoring config, examples on problems, …) — we synthesise them from what
 * the backend does provide so list / detail pages render without breakage.
 */

import { api, isApiAlive } from '../lib/apiClient';
import type {
  Contest,
  CompetitionMode,
  ContestCategory,
  ContestStatus,
  Difficulty,
  LocaleOverrides,
  Problem,
  Example,
  TestCase,
} from '../types';

// ---------------------------------------------------------------------------
// Wire types — what FastAPI actually returns.
// ---------------------------------------------------------------------------

interface BackendContest {
  id: number;
  title: string;
  description: string;
  status: ContestStatus | string;
  mode: CompetitionMode | string;
  is_perpetual: boolean;
  start_time: string;
  end_time: string;
  token_grant: number;
  i18n?: LocaleOverrides;
}

interface BackendSampleCase {
  input: string;
  expected: string;
}

interface BackendProblem {
  id: number;
  contest_id: number;
  title: string;
  description: string;
  difficulty: Difficulty | string;
  points: number;
  problem_type: string;
  time_limit_ms: number;
  memory_limit_mb: number;
  sample_cases: BackendSampleCase[];
  judge_config: Record<string, unknown>;
  i18n?: LocaleOverrides;
}

// ---------------------------------------------------------------------------
// Heuristic field derivation
// ---------------------------------------------------------------------------

const DIFFICULTY_RANK: Record<string, number> = {
  easy: 0,
  medium: 1,
  hard: 2,
  extreme: 3,
};

function pickContestDifficulty(problems: BackendProblem[]): Difficulty {
  if (!problems.length) return 'medium';
  const max = problems.reduce((acc, p) => {
    const rank = DIFFICULTY_RANK[p.difficulty] ?? DIFFICULTY_RANK.medium;
    return Math.max(acc, rank);
  }, 0);
  return (Object.keys(DIFFICULTY_RANK) as Difficulty[]).find(
    (k) => DIFFICULTY_RANK[k] === max
  ) ?? 'medium';
}

function inferCategory(c: BackendContest, problems: BackendProblem[]): ContestCategory {
  const t = c.title.toLowerCase();
  const desc = c.description.toLowerCase();
  const haystack = `${t} ${desc} ${problems.map((p) => p.problem_type).join(' ')}`;

  if (/(ml|machine.?learning|data.?science|churn|classification|regression)/.test(haystack)) {
    return 'data-science';
  }
  if (
    /(optimization|optimi[sz]ation|heuristic|tsp|vrp|drone|routing|annealing|genetic)/.test(
      haystack
    ) ||
    problems.some((p) => p.problem_type === 'optimization')
  ) {
    return 'heuristic';
  }
  if (
    /(http_service|tcp_service|service|maintenance|ticketflow|api|运维|工单)/.test(haystack) ||
    problems.some((p) => p.problem_type === 'http_service' || p.problem_type === 'tcp_service')
  ) {
    return 'heuristic';
  }
  return 'algorithm';
}

function buildTags(c: BackendContest, problems: BackendProblem[]): string[] {
  const tags: string[] = [c.mode as string];
  if (c.mode === 'traditional') tags.push('no-ai');
  if (c.mode === 'hybrid') tags.push('ai-allowed');
  if (c.mode === 'vibe') tags.push('ai-encouraged');
  if (c.token_grant === 0) tags.push('zero-token');
  else if (c.token_grant > 0) tags.push(`${Math.round(c.token_grant / 1000)}k-tokens`);
  if (c.is_perpetual) tags.push('perpetual');
  const types = new Set(problems.map((p) => p.problem_type));
  for (const t of types) tags.push(t);
  return tags;
}

function buildPrize(c: BackendContest): string | undefined {
  if (c.token_grant === 0) return undefined;
  return `${c.token_grant.toLocaleString()} AI tokens`;
}

function statusOrDefault(s: string): ContestStatus {
  if (s === 'active' || s === 'upcoming' || s === 'ended') return s;
  return 'active';
}

function modeOrDefault(m: string): CompetitionMode {
  if (m === 'traditional' || m === 'vibe' || m === 'hybrid') return m;
  return 'traditional';
}

// ---------------------------------------------------------------------------
// Mappers
// ---------------------------------------------------------------------------

function mapProblem(p: BackendProblem): Problem {
  const examples: Example[] = (p.sample_cases ?? []).map((s) => ({
    input: s.input,
    output: s.expected,
  }));
  const testCases: TestCase[] = examples.map((ex, i) => ({
    id: `t${i + 1}`,
    input: ex.input,
    expectedOutput: ex.output,
    isHidden: false,
    points: 0,
  }));

  return {
    id: String(p.id),
    title: p.title,
    description: p.description,
    problemType: p.problem_type,
    inputFormat: '',
    outputFormat: '',
    constraints: [
      `Time limit: ${p.time_limit_ms} ms`,
      `Memory limit: ${p.memory_limit_mb} MB`,
      `Type: ${p.problem_type}`,
    ],
    examples,
    testCases,
    timeLimit: p.time_limit_ms,
    memoryLimit: p.memory_limit_mb,
    points: p.points,
    i18n: p.i18n && Object.keys(p.i18n).length ? p.i18n : undefined,
  };
}

function mapContest(c: BackendContest, problems: BackendProblem[]): Contest {
  const start = new Date(c.start_time);
  const end = new Date(c.end_time);
  const durationMin = Math.max(0, Math.round((end.getTime() - start.getTime()) / 60_000));

  return {
    id: String(c.id),
    title: c.title,
    description: c.description,
    category: inferCategory(c, problems),
    mode: modeOrDefault(c.mode as string),
    status: statusOrDefault(c.status as string),
    difficulty: pickContestDifficulty(problems),
    startTime: start,
    endTime: end,
    duration: durationMin,
    participants: 0,
    prize: buildPrize(c),
    tags: buildTags(c, problems),
    problems: problems.map(mapProblem),
    rules: [
      c.mode === 'traditional'
        ? 'Pure mode — the platform AI gateway is locked off (HTTP 402 on any chat request).'
        : c.mode === 'hybrid'
        ? `AI assistance allowed within a ${c.token_grant.toLocaleString()}-token wallet.`
        : `Vibe-coding contest — AI heavily encouraged. Wallet: ${c.token_grant.toLocaleString()} tokens.`,
      'Best-of-per-problem scoring; resubmissions can only push your contest score up.',
      c.is_perpetual
        ? 'Perpetually open — submit any time.'
        : `Active window: ${start.toLocaleString()} – ${end.toLocaleString()}.`,
    ],
    scoring: {
      type: problems.some((p) => p.problem_type === 'optimization' || p.problem_type === 'ml_classification')
        ? 'optimization'
        : 'partial',
      maxScore: problems.reduce((s, p) => s + (p.points ?? 0), 0) || 1000,
    },
    createdBy: 'platform',
    i18n: c.i18n && Object.keys(c.i18n).length ? c.i18n : undefined,
  };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface ContestFetchResult {
  contests: Contest[];
  /** 'backend' if at least one contest came from the API, else 'mock'. */
  source: 'backend' | 'mock';
  /** First failure encountered while talking to the backend (if any). */
  error: string | null;
}

/**
 * Fetch all contests + their problems from the backend in parallel and map
 * them to the UI's Contest shape. Returns `null` if the backend isn't
 * reachable so callers can fall back to the mock data set.
 */
export async function fetchBackendContests(): Promise<Contest[] | null> {
  if (!(await isApiAlive(2000))) return null;

  let contests: BackendContest[];
  try {
    contests = await api<BackendContest[]>('/api/v1/contests', { anonymous: true });
  } catch (e) {
    console.warn('contestService: GET /contests failed', e);
    return null;
  }
  if (!Array.isArray(contests) || contests.length === 0) return null;

  // Fetch problems for each contest in parallel; tolerate per-contest failures.
  const problemsByContest = await Promise.all(
    contests.map(async (c) => {
      try {
        const ps = await api<BackendProblem[]>(`/api/v1/contests/${c.id}/problems`, {
          anonymous: true,
        });
        return Array.isArray(ps) ? ps : [];
      } catch (e) {
        console.warn(`contestService: GET /contests/${c.id}/problems failed`, e);
        return [];
      }
    })
  );

  return contests.map((c, idx) => mapContest(c, problemsByContest[idx]));
}

/**
 * Server-shape register response. Idempotent — calling twice returns the
 * already-allocated wallet rather than erroring.
 */
export interface RegisterContestResponse {
  contest_id: number;
  remaining_tokens: number;
  score: number;
}

/**
 * Enroll the current user in `contestId` and open their wallet. Safe to
 * call on every IDE mount because the backend treats an existing
 * registration as a no-op and just returns the current balance.
 *
 * Throws `ApiError` on auth / not-found / network failures so the caller
 * can render a meaningful message.
 */
export async function enrollInContest(contestId: number): Promise<RegisterContestResponse> {
  return api<RegisterContestResponse>(`/api/v1/contests/${contestId}/register`, {
    method: 'POST',
    body: {},
  });
}

export interface ProblemStarter {
  problem_id: number;
  files: Record<string, string>;
}

export async function fetchProblemStarter(problemId: number): Promise<ProblemStarter> {
  return api<ProblemStarter>(`/api/v1/problems/${problemId}/starter`, {
    anonymous: true,
  });
}
