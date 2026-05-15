/**
 * Fetches the curated AI model catalog from the backend and groups it into
 * "fast" (non-reasoning) and "thinking" buckets for the IDE selector.
 *
 * The catalog is small and rarely changes, so we cache it in module memory
 * for the lifetime of the tab. localStorage is used to remember the user's
 * last selection so it survives page reloads.
 */
import { useEffect, useState } from 'react';
import { api, isApiAlive } from '../lib/apiClient';

export interface ModelInfo {
  id: string;
  family: string;
  label: string;
  reasoning: boolean;
  tier: string;
  description: string;
}

export interface ModelCatalog {
  default: string;
  upstream: string;
  models: ModelInfo[];
}

const SELECTION_KEY = 'vibearena_selected_model_v2';

let cached: ModelCatalog | null = null;
let inflight: Promise<ModelCatalog | null> | null = null;

async function fetchCatalog(): Promise<ModelCatalog | null> {
  if (cached) return cached;
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      // Cheap liveness probe so we fail fast if the backend is down.
      const alive = await isApiAlive(800);
      if (!alive) return null;
      const data = await api<ModelCatalog>('/api/v1/ai/models');
      if (data && Array.isArray(data.models)) {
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

export function getStoredModel(): string | null {
  try { return localStorage.getItem(SELECTION_KEY); } catch { return null; }
}

export function storeModel(id: string | null): void {
  try {
    if (id) localStorage.setItem(SELECTION_KEY, id);
    else localStorage.removeItem(SELECTION_KEY);
  } catch { /* no-op */ }
}

function pickUsableModel(data: ModelCatalog, stored: string | null): string {
  if (stored && data.models.some((m) => m.id === stored)) return stored;
  return data.default;
}

export interface UseModelsState {
  catalog: ModelCatalog | null;
  loading: boolean;
  selected: string | null;
  setSelected: (id: string) => void;
}

export function useModels(): UseModelsState {
  const [catalog, setCatalog] = useState<ModelCatalog | null>(cached);
  const [loading, setLoading] = useState<boolean>(!cached);
  const [selected, setSelectedState] = useState<string | null>(
    cached ? pickUsableModel(cached, getStoredModel()) : null,
  );

  useEffect(() => {
    let alive = true;
    if (!cached) {
      fetchCatalog()
        .then((data) => {
          if (!alive) return;
          setCatalog(data);
          setLoading(false);
          if (data) {
            const next = pickUsableModel(data, getStoredModel());
            setSelectedState(next);
            storeModel(next);
          }
        });
    } else {
      const next = pickUsableModel(cached, getStoredModel());
      if (!selected || selected !== next) {
        setSelectedState(next);
        storeModel(next);
      }
    }
    return () => { alive = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setSelected = (id: string) => {
    setSelectedState(id);
    storeModel(id);
  };

  return { catalog, loading, selected, setSelected };
}
