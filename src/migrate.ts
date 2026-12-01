import type { AppState, Profile } from './engine';
import { blankProfile, type Today } from './today';

/** Upgrade saved phone data in place. Draft workouts that predate blocks are dropped. History is kept. */
export function migrateProfile(raw: unknown): Profile | null {
  if (raw == null || typeof raw !== 'object') return null;
  const p = raw as Partial<Profile>;
  return {
    ...blankProfile(),
    ...p,
    units: p.units === 'kg' ? 'kg' : 'lb',
    experience: p.experience === 1 || p.experience === 3 ? p.experience : 2,
    bags: Array.isArray(p.bags) ? p.bags : [],
    kettlebells: Array.isArray(p.kettlebells) ? p.kettlebells : [],
    excluded: Array.isArray(p.excluded) ? p.excluded : [],
    painAreas: Array.isArray(p.painAreas) ? p.painAreas : [],
    favorites: Array.isArray(p.favorites) ? p.favorites : [],
    daysPerWeek: p.daysPerWeek || 4,
    sessionMinutes: p.sessionMinutes || 45,
    programId: p.programId || 'hybrid',
    startDate: p.startDate || blankProfile().startDate,
    unlockAdvanced: !!p.unlockAdvanced,
  };
}

export function migrateState(raw: unknown): AppState {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Partial<AppState>;
  return {
    patterns: s.patterns && typeof s.patterns === 'object' ? s.patterns : {},
    paused: s.paused && typeof s.paused === 'object' ? s.paused : {},
    weekSetAdj: typeof s.weekSetAdj === 'number' ? s.weekSetAdj : 0,
    weekAdjFor: s.weekAdjFor,
    log: Array.isArray(s.log) ? s.log : [],
    workouts: Array.isArray(s.workouts) ? s.workouts : [],
    weightLog: Array.isArray(s.weightLog) ? s.weightLog : [],
  };
}

export function migrateToday(raw: unknown): Today | null {
  if (!raw || typeof raw !== 'object') return null;
  const t = raw as Today;
  if (!t.session || !Array.isArray(t.session.blocks) || !t.session.blocks.length) return null;
  return { ...t, results: t.results ?? {}, extraExclude: t.extraExclude ?? [], marks: t.marks ?? {} };
}
