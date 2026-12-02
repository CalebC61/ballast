import type { AppState, Profile, Session, WorkoutBlock } from './engine';
import { TIMING } from './timing';
import type { WeekPlan } from './week';
import { blankProfile, type ActiveRun, type Today } from './today';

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
    kbSandbags: Array.isArray(p.kbSandbags) ? p.kbSandbags : [],
    excluded: Array.isArray(p.excluded) ? p.excluded : [],
    painAreas: Array.isArray(p.painAreas) ? p.painAreas : [],
    favorites: Array.isArray(p.favorites) ? p.favorites : [],
    daysPerWeek: Math.min(6, Math.max(2, p.daysPerWeek || 4)),
    sessionMinutes: Math.min(90, Math.max(20, p.sessionMinutes || TIMING.defaultMinutes)),
    programId: p.programId || 'hybrid',
    goal: p.goal === 'strength' || p.goal === 'hybrid' || p.goal === 'ruck' || p.goal === 'general' ? p.goal : (p.programId === 'hybrid' ? 'hybrid' : 'general'),
    variety: p.variety === 'mix' ? 'mix' : 'strict',
    ruckConservative: !!p.ruckConservative,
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

function blocksFromItems(session: Session): WorkoutBlock[] {
  return (session.items ?? []).map((it, i) => ({
    id: `kept${i + 1}`, kind: 'main' as const, title: it.name, formatId: 'strength', formatName: 'Straight sets',
    summary: `${it.sets} sets`, howTo: ['Finish the sets you still have, then save.'],
    clock: { mode: 'rest' as const, minutes: 1.5 }, restSec: 90, rounds: it.sets,
    exercises: [{ exerciseId: it.exerciseId, name: it.name, sets: it.sets, reps: [...(it.reps ?? [])], dose: it.dose, amount: it.amount, load: it.load, cue: '', itemIdx: i }],
  }));
}

export function migrateToday(raw: unknown): Today | null {
  if (!raw || typeof raw !== 'object') return null;
  const t = raw as Today;
  if (!t.session) return null;
  const blocks = Array.isArray(t.session.blocks) && t.session.blocks.length ? t.session.blocks : blocksFromItems(t.session);
  if (!blocks.length) return null;
  return { ...t, session: { ...t.session, blocks }, results: t.results ?? {}, extraExclude: t.extraExclude ?? [], marks: t.marks ?? {} };
}

export function migrateWeek(raw: unknown): WeekPlan | null {
  if (!raw || typeof raw !== 'object') return null;
  const w = raw as WeekPlan;
  if (typeof w.weekStart !== 'string' || !Array.isArray(w.days) || w.days.length !== 7) return null;
  return w;
}

export function migrateRun(raw: unknown): ActiveRun | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<ActiveRun>;
  if (r.kind !== 'run' && r.kind !== 'jog' && r.kind !== 'ruck' && r.kind !== 'hiit') return null;
  if (typeof r.startedAt !== 'number') return null;
  return {
    kind: r.kind, startedAt: r.startedAt, pausedAcc: r.pausedAcc ?? 0, pauseAt: r.pauseAt ?? null,
    meters: r.meters ?? 0, ruck: r.ruck ?? 0, effort: r.effort === 'low' || r.effort === 'hard' ? r.effort : 'moderate', manual: r.manual ?? '',
    aimMin: typeof r.aimMin === 'number' ? r.aimMin : undefined,
    aimM: typeof r.aimM === 'number' ? r.aimM : undefined,
  };
}
