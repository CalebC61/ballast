import type { AppState, ItemResult, Profile, Readiness, Session, SessionKind } from './engine';
import type { WeekPlan } from './week';
import { TIMING } from './timing';
import type { SetMark } from './plan';

export type RunKind = 'run' | 'jog' | 'ruck' | 'hiit';
export interface ActiveRun {
  kind: RunKind;
  startedAt: number;
  pausedAcc: number;
  pauseAt: number | null;
  meters: number;
  ruck: number;
  effort: 'low' | 'moderate' | 'hard';
  manual: string;
  aimMin?: number;
  aimM?: number;
  /** The plan day this run belongs to. Ad-hoc runs omit it and stay off the week. */
  date?: string;
  planned?: boolean;
}

export interface Today {
  session: Session;
  results: Record<string, ItemResult>;
  extraExclude: string[];
  readiness: Readiness;
  minutes: number;
  kind?: SessionKind;
  startedAt?: number;
  /** Explicit pause of the whole session. Block clocks do not use these. */
  sessionPauseAt?: number;
  sessionPausedAcc?: number;
  checked?: Record<string, boolean>;
  score?: string;
  marks?: Record<string, SetMark>;
  openKey?: string;
  /** Live part index, so Back from an exercise returns to that part. */
  partAt?: number;
  /** Rest is the bridge into the next part, not a pause between sets. */
  restHandoff?: boolean;
  /** A timed finisher is waiting for Start. No rest is inserted in front of it. */
  holdClock?: boolean;
  restUntil?: number;
  restFor?: string;
  notes?: Record<string, string>;
  drops?: Record<string, true>;
  rounds?: number;
  /** Screen to reopen after a reload or a killed tab. */
  place?: 'overview' | 'active' | 'logging';
  /** Unscaled session. Readiness and duration edits start from this, and only before Start. */
  plan?: Session;
  /** plan: the week's own session. preset/custom/built replace that day only when Start is pressed. */
  origin?: 'plan' | 'preset' | 'custom' | 'built';
  preset?: { id: 'full' | 'conditioning'; seed: number };
  /** Week as it was before Start, so Discard can put it back. */
  weekBefore?: WeekPlan;
}

export const today = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
export const newId = () => Math.random().toString(36).slice(2, 10);
export const blankProfile = (): Profile => ({
  units: 'lb', bodyweight: 0, bags: [], kettlebells: [], kbSandbags: [], experience: 2, programId: 'sandbag', eventDate: '', startDate: today(),
  daysPerWeek: 3, sessionMinutes: TIMING.defaultMinutes, restCompound: 120, restAccessory: 90, excluded: [], painAreas: [], unlockAdvanced: false, favorites: [], name: '', notify: false,
  trainingDays: [0, 2, 4], preferredTypes: ['strength', 'emom'],
  goal: 'strength', variety: 'strict', ruckConservative: false,
});
export const emptyState = (): AppState => ({ patterns: {}, paused: {}, weekSetAdj: 0, log: [], workouts: [], weightLog: [] });

export function blankToday(session: Session, readiness: Readiness = 'normal'): Today {
  return {
    session, plan: session, results: {}, extraExclude: [], readiness,
    minutes: session.minutes, kind: session.kind, marks: {}, place: 'overview',
  };
}

export function download(name: string, text: string, type = 'text/csv') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
}
