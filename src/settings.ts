import { DATA } from './engine/data';
import type { Profile } from './engine/types';
import { goalChips } from './engine/select';
import { goalOf } from './engine/weekplan';
import { TIMING } from './timing';

export const CARDIO = ['run', 'jog', 'ruck'] as const;
export const DEFAULT_TYPES = ['strength', 'emom', 'amrap', 'fortime', 'run', 'ruck'];

export interface TrainingSettings {
  units: Profile['units'];
  sessionMinutes: number;
  trainingDays: number[];
  preferredTypes: string[];
  daysPerWeek: number;
  experience: Profile['experience'];
  programId: string;
  notify: boolean;
  restCompound: number;
  restAccessory: number;
}

/** Spread the days they already chose. The count stays the same. */
export function spreadTheseDays(count: number) {
  const n = Math.min(6, Math.max(2, Math.round(count) || 2));
  return { daysPerWeek: n, trainingDays: defaultTrainingDays(n), label: `Spread these ${n} days` };
}

export function defaultTrainingDays(n: number): number[] {
  const map: Record<number, number[]> = { 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 3, 4], 6: [0, 1, 2, 3, 4, 5], 7: [0, 1, 2, 3, 4, 5, 6] };
  return map[Math.min(7, Math.max(2, n))] ?? [0, 2, 4];
}

export function trainingDaysOf(p: Profile) {
  const picked = (p.trainingDays ?? []).filter(d => d >= 0 && d <= 6);
  return picked.length ? [...new Set(picked)].sort((a, b) => a - b) : defaultTrainingDays(p.daysPerWeek || 4);
}

export function preferredTypesOf(p: Profile) {
  const known = new Set<string>([...DATA.formats.map(f => f.id), ...CARDIO, 'strength']);
  const picked = (p.preferredTypes ?? []).filter(id => known.has(id) || ['run', 'ruck', 'racesim', 'intervals', 'carries', 'ladder', 'complex', 'strength'].includes(id));
  return picked.length ? picked : goalChips(goalOf(p));
}

/** The only reader for training preferences. Screens should not invent a second copy. */
export function readSettings(p: Profile): TrainingSettings {
  const trainingDays = trainingDaysOf(p);
  return {
    units: p.units,
    sessionMinutes: p.sessionMinutes || TIMING.defaultMinutes,
    trainingDays,
    preferredTypes: preferredTypesOf(p),
    daysPerWeek: trainingDays.length,
    experience: p.experience,
    programId: p.programId,
    notify: !!p.notify,
    restCompound: p.restCompound ?? 120,
    restAccessory: p.restAccessory ?? 90,
  };
}

/** The only writer for training preferences. Gear, name and pain stay on the profile beside this. */
export function writeSettings(p: Profile, patch: Partial<Profile>): Profile {
  const next: Profile = { ...p, ...patch };
  if (patch.trainingDays) {
    next.trainingDays = [...new Set(patch.trainingDays)].sort((a, b) => a - b);
    next.daysPerWeek = next.trainingDays.length;
  }
  if (patch.sessionMinutes && (patch.sessionMinutes < 20 || patch.sessionMinutes > 90)) next.sessionMinutes = p.sessionMinutes;
  return next;
}

export function settingsSignature(p: Profile) {
  const s = readSettings(p);
  return `${s.programId}|${goalOf(p)}|${p.variety ?? 'strict'}|${s.sessionMinutes}|${s.trainingDays.join(',')}|${s.preferredTypes.join(',')}`;
}
