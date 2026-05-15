/**
 * Fetches ``GET /api/v1/sandbox/languages`` once per tab and caches the result.
 * ``available`` maps canonical ids → toolchain present in the configured judge
 * image (via a quick docker probe); when null, treat every catalogued language
 * as selectable so offline UIs still work.
 */
import { useEffect, useState } from 'react';
import { api, isApiAlive } from '../lib/apiClient';

export interface SandboxLanguagesPayload {
  languages: string[];
  aliases: Record<string, string>;
  available?: Record<string, boolean> | null;
}

let cached: SandboxLanguagesPayload | null = null;
let inflight: Promise<SandboxLanguagesPayload | null> | null = null;

async function fetchLanguages(): Promise<SandboxLanguagesPayload | null> {
  if (cached) return cached;
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const alive = await isApiAlive(800);
      if (!alive) return null;
      const data = await api<SandboxLanguagesPayload>('/api/v1/sandbox/languages');
      if (data?.languages?.length) {
        cached = data;
        return data;
      }
      return null;
    } catch {
      return null;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

export interface UseSandboxLanguagesResult {
  /** Canonical ids the backend judge knows about (stable order). */
  languages: string[];
  aliases: Record<string, string>;
  /** Per-id toolchain availability from the docker image; null = unknown (assume all ok). */
  available: Record<string, boolean> | null;
  ready: boolean;
}

export function useSandboxLanguages(): UseSandboxLanguagesResult {
  const [state, setState] = useState<UseSandboxLanguagesResult>({
    languages: cached?.languages ?? [],
    aliases: cached?.aliases ?? {},
    available: cached?.available ?? null,
    ready: Boolean(cached),
  });

  useEffect(() => {
    let alive = true;
    if (cached) return;
    fetchLanguages().then((data) => {
      if (!alive || !data) {
        if (alive) {
          setState((s) => ({ ...s, ready: true }));
        }
        return;
      }
      setState({
        languages: data.languages,
        aliases: data.aliases,
        available: data.available ?? null,
        ready: true,
      });
    });
    return () => { alive = false; };
  }, []);

  return state;
}
