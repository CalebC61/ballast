import type { Session } from './engine';
import { blankToday, type ActiveRun, type RunKind, type Today } from './today';
import { applyStartedWorkout, type WeekPlan } from './week';

const CARDIO = new Set(['run', 'jog', 'ruck', 'hiit', 'intervals']);

/** What a Train tile is allowed to do. It never starts a clock. */
export function tileAction(type: string): 'cardio' | 'strength' | 'rest' {
  if (type === 'rest') return 'rest';
  if (CARDIO.has(type)) return 'cardio';
  return 'strength';
}

export function cardioKindOf(type: string): RunKind | null {
  if (type === 'run' || type === 'jog' || type === 'ruck' || type === 'hiit') return type;
  if (type === 'intervals') return 'hiit';
  return null;
}

/** Opening a strength day prepares the overview. The clock stays off until Start. */
export function previewStrength(session: Session): Today {
  const draft = blankToday(session);
  delete draft.startedAt;
  return draft;
}

export function startStrength(today: Today, now: number): Today {
  return { ...today, startedAt: today.startedAt ?? now, place: 'active' };
}

/** Start, and if this session was built or custom, take today's slot and shift only the days that clash. */
export function commitStartedWorkout(week: WeekPlan | null, today: Today, now: number, logged: Set<string>) {
  const live = startStrength(today, now);
  const built = today.origin === 'preset' || today.origin === 'custom' || today.origin === 'built';
  if (!week || !built) return { week, today: live };
  const weekBefore = today.weekBefore ?? structuredClone(week);
  return {
    week: applyStartedWorkout(week, live.session, live.session.date, logged),
    today: { ...live, weekBefore },
  };
}

export function startRun(kind: RunKind, now: number, plan: { minutes?: number; meters?: number; ruck?: number; date?: string; planned?: boolean } = {}): ActiveRun {
  return {
    kind, startedAt: now, pausedAcc: 0, pauseAt: null, meters: 0,
    ruck: plan.ruck ?? 0, effort: 'moderate', manual: '',
    aimMin: plan.minutes, aimM: plan.meters, date: plan.date, planned: plan.planned,
  };
}

/** Drop an accidental workout. History is the same object, with nothing added. The week goes back to the snapshot taken at Start. */
export function discardWorkout<T extends { log: unknown[] }>(state: T) {
  return { today: null as Today | null, run: null as ActiveRun | null, state };
}

export function discardInProgress(today: Today | null, week: WeekPlan | null) {
  return { today: null as Today | null, run: null as ActiveRun | null, week: today?.weekBefore ?? week };
}
