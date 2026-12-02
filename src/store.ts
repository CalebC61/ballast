import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import type { AppState, Profile } from './engine';
import { migrateProfile, migrateRun, migrateState, migrateToday, migrateWeek } from './migrate';
import { STORAGE_FULL, writeState, writeStorage } from './track';
import { emptyState, type Today } from './today';

const K = { profile: 'ballast.profile', state: 'ballast.state', today: 'ballast.today', run: 'ballast.run', week: 'ballast.week' };
export const storageFullEvent = 'ballast-storage-full';
const load = <T,>(k: string, def: T): T => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) as T : def; } catch { return def; } };

function upgraded<T>(key: keyof typeof K, raw: T): T {
  if (key === 'profile') return migrateProfile(raw) as T;
  if (key === 'state') return migrateState(raw) as T;
  if (key === 'run') return migrateRun(raw) as T;
  if (key === 'week') return migrateWeek(raw) as T;
  return migrateToday(raw) as T;
}

export function usePersist<T>(k: keyof typeof K, def: T): [T, Dispatch<SetStateAction<T>>] {
  const [v, setV] = useState<T>(() => upgraded(k, load(K[k], def)));
  useEffect(() => {
    const key = K[k];
    const result = k === 'state' ? writeState(localStorage, key, v) : writeStorage(localStorage, key, v == null ? null : JSON.stringify(v));
    if (!result.ok || ('stripped' in result && result.stripped)) {
      window.dispatchEvent(new CustomEvent(storageFullEvent, { detail: STORAGE_FULL }));
    }
  }, [k, v]);
  return [v, setV];
}

export { emptyState };
export type { Today, Profile, AppState };
