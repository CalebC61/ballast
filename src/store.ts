import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import type { AppState, Profile } from './engine';
import { migrateProfile, migrateState, migrateToday } from './migrate';
import { emptyState, type Today } from './today';

const K = { profile: 'ballast.profile', state: 'ballast.state', today: 'ballast.today' };
const load = <T,>(k: string, def: T): T => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) as T : def; } catch { return def; } };

function upgraded<T>(key: keyof typeof K, raw: T): T {
  if (key === 'profile') return migrateProfile(raw) as T;
  if (key === 'state') return migrateState(raw) as T;
  return migrateToday(raw) as T;
}

export function usePersist<T>(k: keyof typeof K, def: T): [T, Dispatch<SetStateAction<T>>] {
  const [v, setV] = useState<T>(() => upgraded(k, load(K[k], def)));
  useEffect(() => {
    try {
      if (v === undefined || v === null) localStorage.removeItem(K[k]);
      else localStorage.setItem(K[k], JSON.stringify(v));
    } catch { /* storage full: keep the in-memory session */ }
  }, [k, v]);
  return [v, setV];
}

export { emptyState };
export type { Today, Profile, AppState };
