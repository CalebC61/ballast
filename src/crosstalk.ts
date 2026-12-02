import raw from './data/crosstalk.json';
import { DATA } from './engine/data';
import { daysBetween, exById } from './engine/core';
import type { AppState } from './engine/types';

interface Dose { minutes: number; distanceM: number; ruck: number }
export const CROSSTALK = raw as {
  note: string;
  legPatterns: string[];
  cardioLookbackDays: number;
  legLookbackDays: number;
  cardio: { minutesAtFullCut: number; distanceMAtFullCut: number; ruckAtFullCut: number; maxVolumeCut: number };
  heavyLeg: { setsAtFullCut: number; maxMinutesCut: number; maxDistanceCut: number; maxRuckCut: number };
  defaults: { run: Dose; jog: Dose; ruck: Dose };
};

export const LEG_PATTERNS = CROSSTALK.legPatterns;

function gapOk(from: string, to: string, max: number, includeToday: boolean) {
  const gap = daysBetween(from, to);
  return gap >= (includeToday ? 0 : 1) && gap <= max;
}

/** Fraction of lower-body sets to remove after a recent run, jog or ruck. 0 when nothing qualifies. */
export function legCutFraction(state: AppState, date: string) {
  let minutes = 0;
  let distanceM = 0;
  let ruck = 0;
  for (const l of state.log) {
    if (l.kind !== 'offplan' || !l.offplan) continue;
    if (!gapOk(l.date, date, CROSSTALK.cardioLookbackDays, true)) continue;
    if (!/run|jog|ruck/i.test(l.offplan.type || '')) continue;
    minutes += l.offplan.minutes || 0;
    distanceM += l.distanceM || l.offplan.distanceM || 0;
    ruck = Math.max(ruck, l.offplan.ruck || 0);
  }
  if (minutes <= 0 && distanceM <= 0 && ruck <= 0) return 0;
  const c = CROSSTALK.cardio;
  const frac = Math.min(1, Math.max(
    c.minutesAtFullCut ? minutes / c.minutesAtFullCut : 0,
    c.distanceMAtFullCut ? distanceM / c.distanceMAtFullCut : 0,
    ruck > 0 && c.ruckAtFullCut ? ruck / c.ruckAtFullCut : 0,
  ));
  return c.maxVolumeCut * frac;
}

function legSets(state: AppState, date: string) {
  let sets = 0;
  for (const l of state.log) {
    if (l.kind !== 'session' || !l.session) continue;
    if (!gapOk(l.date, date, CROSSTALK.legLookbackDays, false)) continue;
    for (const it of l.session.items ?? []) {
      const pat = exById(DATA, it.exerciseId)?.pattern;
      if (pat && LEG_PATTERNS.includes(pat)) sets += it.sets || 0;
    }
  }
  return sets;
}

export interface CardioDose { minutes: number; distanceM: number; ruck: number; softened: boolean; note: string }

/** Next run or ruck. Heavy leg work shortens it and lightens a ruck. */
export function cardioDose(state: AppState, date: string, kind: 'run' | 'jog' | 'ruck', baseMinutes: number, ownedRuck = 0): CardioDose {
  const def = CROSSTALK.defaults[kind];
  const sets = legSets(state, date);
  const frac = Math.min(1, sets / Math.max(1, CROSSTALK.heavyLeg.setsAtFullCut));
  const h = CROSSTALK.heavyLeg;
  const minutes = Math.max(10, Math.round(baseMinutes * (1 - frac * h.maxMinutesCut)));
  const distanceM = Math.max(0, Math.round(def.distanceM * (baseMinutes / Math.max(1, def.minutes)) * (1 - frac * h.maxDistanceCut)));
  const carried = kind === 'ruck' ? ownedRuck : 0;
  const ruck = kind === 'ruck' ? Math.max(0, Math.round(carried * (1 - frac * h.maxRuckCut))) : 0;
  const softened = frac > 0;
  return {
    minutes, distanceM, ruck, softened,
    note: softened ? 'Legs worked recently, so this effort is shorter and easier.' : '',
  };
}
