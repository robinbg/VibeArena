/**
 * Source of truth for contest data in the UI.
 *
 * Render strategy (no flash-of-mock-content, stale-while-revalidate):
 *
 *   1. Initial state hydrates synchronously from localStorage so any return
 *      visit, back/forward navigation, or page-internal route change shows
 *      the previously-fetched contests with **zero flicker**.
 *   2. On every mount we still kick off a `fetchBackendContests()` to refresh
 *      in the background; cache is overwritten when fresh data arrives.
 *   3. On a *cold* first paint (no cache, no prior visit) we render an empty
 *      list, NOT the mock contests. The list page briefly shows
 *      "0 contests found" for ~one RTT, which is far less misleading than
 *      flashing the wrong titles.
 *   4. Mock contests are reserved as a real fallback for when the backend is
 *      unreachable (offline demo, broken deploy). They only appear after the
 *      fetch promise has resolved with `null`.
 */

import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Contest } from '../types';
import { sampleContests } from '../data/contests';
import { fetchBackendContests } from '../services/contestService';

// Bump this if the Contest shape changes incompatibly so old clients can
// drop their cache automatically.
//   v1 — initial backend-driven payload
//   v2 — added Contest.i18n / Problem.i18n bilingual overrides
const CACHE_KEY = 'vibearena_contests_cache_v2';
// Cache eviction window — older entries are ignored on read so users with
// extremely stale caches don't see ghost content for a long time.
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

interface CacheEnvelope {
  savedAt: number;
  contests: Contest[];
}

function reviveDates(c: Contest): Contest {
  return {
    ...c,
    startTime: new Date(c.startTime as unknown as string),
    endTime: new Date(c.endTime as unknown as string),
  };
}

function loadCache(): Contest[] | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const env = JSON.parse(raw) as CacheEnvelope;
    if (
      !env ||
      typeof env.savedAt !== 'number' ||
      !Array.isArray(env.contests) ||
      env.contests.length === 0 ||
      Date.now() - env.savedAt > CACHE_TTL_MS
    ) {
      return null;
    }
    return env.contests.map(reviveDates);
  } catch {
    return null;
  }
}

function saveCache(contests: Contest[]): void {
  try {
    const env: CacheEnvelope = { savedAt: Date.now(), contests };
    localStorage.setItem(CACHE_KEY, JSON.stringify(env));
  } catch {
    /* localStorage may be unavailable / quota exceeded; skip caching */
  }
}

function translateMockContests(t: (key: string, opts?: object) => unknown): Contest[] {
  return sampleContests.map((contest) => {
    const translated: Contest = { ...contest };

    const titleKey = `contests.${contest.id}.title`;
    const tt = t(titleKey) as string;
    if (tt && tt !== titleKey) translated.title = tt;

    const descKey = `contests.${contest.id}.description`;
    const td = t(descKey) as string;
    if (td && td !== descKey) translated.description = td;

    const prizeKey = `contests.${contest.id}.prize`;
    const tp = t(prizeKey) as string;
    if (tp && tp !== prizeKey) translated.prize = tp;

    const rulesKey = `contests.${contest.id}.rules`;
    const tr = t(rulesKey, { returnObjects: true });
    if (Array.isArray(tr)) translated.rules = tr as string[];

    if (contest.problems && contest.problems.length > 0) {
      translated.problems = contest.problems.map((problem) => {
        const tProblem = { ...problem };
        const ptKey = `contests.${contest.id}.problems.${problem.id}.title`;
        const ptt = t(ptKey) as string;
        if (ptt && ptt !== ptKey) tProblem.title = ptt;

        const pdKey = `contests.${contest.id}.problems.${problem.id}.description`;
        const ptd = t(pdKey) as string;
        if (ptd && ptd !== pdKey) tProblem.description = ptd;

        const ifKey = `contests.${contest.id}.problems.${problem.id}.inputFormat`;
        const pif = t(ifKey) as string;
        if (pif && pif !== ifKey) tProblem.inputFormat = pif;

        const ofKey = `contests.${contest.id}.problems.${problem.id}.outputFormat`;
        const pof = t(ofKey) as string;
        if (pof && pof !== ofKey) tProblem.outputFormat = pof;

        const conKey = `contests.${contest.id}.problems.${problem.id}.constraints`;
        const pcon = t(conKey, { returnObjects: true });
        if (Array.isArray(pcon)) tProblem.constraints = pcon as string[];

        const hintsKey = `contests.${contest.id}.problems.${problem.id}.hints`;
        const phints = t(hintsKey, { returnObjects: true });
        if (Array.isArray(phints) && problem.hints) {
          tProblem.hints = phints as string[];
        }
        return tProblem;
      });
    }

    return translated;
  });
}

type FetchState =
  | { kind: 'loading' }
  | { kind: 'cached'; contests: Contest[] }
  | { kind: 'fresh'; contests: Contest[] }
  | { kind: 'failed' };

// Module-level singleton state so multiple components mounting the hook
// share one fetch and one cache update — no per-component refetch storms.
let sharedState: FetchState = (() => {
  const cached = loadCache();
  return cached ? { kind: 'cached', contests: cached } : { kind: 'loading' };
})();
const subscribers = new Set<(s: FetchState) => void>();
let inFlight = false;

function setShared(next: FetchState): void {
  sharedState = next;
  for (const cb of subscribers) cb(next);
}

function ensureFetched(): void {
  if (inFlight) return;
  inFlight = true;
  fetchBackendContests()
    .then((data) => {
      if (data && data.length > 0) {
        saveCache(data);
        setShared({ kind: 'fresh', contests: data });
      } else {
        setShared({ kind: 'failed' });
      }
    })
    .catch(() => {
      setShared({ kind: 'failed' });
    })
    .finally(() => {
      inFlight = false;
    });
}

function useFetchState(): FetchState {
  const [state, setState] = useState<FetchState>(sharedState);
  useEffect(() => {
    subscribers.add(setState);
    ensureFetched();
    return () => {
      subscribers.delete(setState);
    };
  }, []);
  return state;
}

function pickLocale(lang: string): string {
  // Normalize "zh-CN", "zh-Hans", "zh" → "zh"; everything else falls back to "en".
  if (!lang) return 'en';
  const lower = lang.toLowerCase();
  if (lower === 'zh' || lower.startsWith('zh-') || lower.startsWith('zh_')) return 'zh';
  return 'en';
}

/**
 * Overlay backend-provided bilingual fields onto each contest/problem so the
 * UI shows the right language without refetching. Falls through to canonical
 * `title`/`description` whenever the locale-specific override is missing.
 */
function applyBackendI18n(contests: Contest[], lang: string): Contest[] {
  const locale = pickLocale(lang);
  return contests.map((c) => {
    const cOverride = c.i18n?.[locale];
    const next: Contest = { ...c };
    if (cOverride?.title) next.title = cOverride.title;
    if (cOverride?.description) next.description = cOverride.description;

    if (c.problems && c.problems.length > 0) {
      next.problems = c.problems.map((p) => {
        const pOverride = p.i18n?.[locale];
        if (!pOverride) return p;
        return {
          ...p,
          title: pOverride.title || p.title,
          description: pOverride.description || p.description,
        };
      });
    }
    return next;
  });
}

export function useTranslatedContests(): Contest[] {
  const { t, i18n } = useTranslation();
  const state = useFetchState();

  return useMemo(() => {
    if (state.kind === 'fresh' || state.kind === 'cached') {
      return applyBackendI18n(state.contests, i18n.language);
    }
    if (state.kind === 'failed') {
      return translateMockContests(t as (key: string, opts?: object) => unknown);
    }
    // 'loading' — render nothing. Pages should check `useContestsLoading()`
    // and show a skeleton while we wait, instead of the "0 found" empty state.
    return [];
  }, [t, i18n.language, state]);
}

/**
 * True iff we still don't know what contests exist (cold first paint). Use
 * this to render a skeleton/spinner instead of an empty/no-results state.
 */
export function useContestsLoading(): boolean {
  const state = useFetchState();
  return state.kind === 'loading';
}

export function useTranslatedContest(id: string): Contest | undefined {
  const contests = useTranslatedContests();
  return useMemo(() => contests.find((c) => c.id === id), [contests, id]);
}
