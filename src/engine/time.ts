import raw from '../data/duration.json';
import { metconCap } from './coach';
import type { Session, SessionCode, WorkoutBlock } from './types';

type Budget = { warmup: number; main: number; extra: number; cooldown: number };
type Anchors = Record<'30' | '45' | '60', Budget>;
export const DURATION = raw as {
  tolerancePct: number; toleranceMin: number; secPerRep: number; secPerRepBallistic: number;
  setupSec: number; minSetSec: number; transitionMin: number; metconSetupMin: number;
  minMinutes: number; maxMinutes: number;
  budgets: Record<SessionCode, Anchors>;
};

const METCON = new Set(['emom', 'e2mom', 'amrap', 'fortime', 'chipper', 'deathby', 'intervals', 'density', 'ladder', 'complex']);
const TIMED = new Set(['run_easy', 'run_walk', 'run_intervals', 'ruck_easy', 'ruck_long', 'ruck_intervals', 'flow', 'minisim', 'halfsim', 'fullsim', 'racesim', 'steady']);

/** The estimate has to land on the time the person picked. The floor is one minute. */
export function toleranceMinutes(target: number) {
  return Math.max(DURATION.toleranceMin, DURATION.tolerancePct * target);
}

export function withinDuration(est: number, target: number) {
  return Math.abs(est - target) <= toleranceMinutes(target) + 1e-6;
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function mix(a: Budget, b: Budget, t: number): Budget {
  return {
    warmup: lerp(a.warmup, b.warmup, t),
    main: lerp(a.main, b.main, t),
    extra: lerp(a.extra, b.extra, t),
    cooldown: lerp(a.cooldown, b.cooldown, t),
  };
}

/** Minute budgets for a session kind. Between 30/45/60 the blocks are blended. Under 30 is one block. Over 60 grows strength, then conditioning. */
export function blockBudget(kind: SessionCode, target: number): Budget {
  const table = DURATION.budgets[kind] ?? DURATION.budgets.S;
  if (target < 30) return { warmup: 4, main: Math.max(8, target - 6), extra: 0, cooldown: 2 };
  if (target > 60) {
    const base = table['60'];
    let left = target - 60;
    const toMain = Math.min(10, left);
    left -= toMain;
    const toExtra = Math.min(25, Math.max(0, left));
    left -= toExtra;
    return { warmup: base.warmup, main: base.main + toMain + left, extra: base.extra + toExtra, cooldown: base.cooldown };
  }
  const points: [number, Budget][] = [[30, table['30']], [45, table['45']], [60, table['60']]];
  let lo = points[0], hi = points[points.length - 1];
  for (let i = 0; i < points.length - 1; i++) if (target >= points[i][0] && target <= points[i + 1][0]) { lo = points[i]; hi = points[i + 1]; }
  const span = hi[0] - lo[0] || 1;
  return mix(lo[1], hi[1], (target - lo[0]) / span);
}

function strengthMinutes(b: WorkoutBlock) {
  const rest = b.restSec ?? 90;
  let sec = 0;
  for (const ex of b.exercises) {
    const reps = ex.reps.length ? ex.reps.reduce((s, r) => s + r, 0) / ex.reps.length : 8;
    const ballistic = /snatch|swing|throw|clean|jerk/i.test(ex.name);
    const work = Math.max(DURATION.minSetSec, reps * (ballistic ? DURATION.secPerRepBallistic : DURATION.secPerRep) + DURATION.setupSec);
    sec += Math.max(1, ex.sets) * (work + rest);
  }
  sec += DURATION.transitionMin * 60 * Math.max(1, b.exercises.length);
  return sec / 60;
}

export function blockModelMinutes(b: WorkoutBlock) {
  if (b.kind === 'warmup' || b.kind === 'cooldown' || b.kind === 'finisher') return b.clock?.minutes || 0;
  if (!b.exercises.length || TIMED.has(b.formatId)) return b.clock?.minutes || 0;
  if (b.formatId === 'tabata' || b.clock?.mode === 'tabata' || b.clock?.mode === 'interval') return b.clock?.minutes || 0;
  if (METCON.has(b.formatId)) return (b.clock?.minutes || 0) + DURATION.metconSetupMin;
  return strengthMinutes(b);
}

/** Modelled minutes from warm-up, work, rest, and cool-down. This is the number the fitter aims at. */
export function modelMinutes(session: Session) {
  return session.blocks.reduce((sum, b) => sum + blockModelMinutes(b), 0);
}

/** Keep interval rounds and the minute field describing the same block. */
function alignClock(b: WorkoutBlock) {
  const c = b.clock;
  if ((c.mode !== 'tabata' && c.mode !== 'interval') || !c.work || !c.rest) return;
  const per = c.work + c.rest;
  const rounds = Math.max(1, Math.round((c.minutes * 60) / per));
  b.clock = { ...c, rounds, minutes: Math.round((rounds * per) / 60 * 10) / 10 };
  b.rounds = rounds;
}

function bumpClock(b: WorkoutBlock | undefined, delta: number, min: number, max: number) {
  if (!b) return false;
  const next = Math.round((b.clock.minutes + delta) * 10) / 10;
  if (next < min - 1e-6 || next > max + 1e-6) return false;
  b.clock = { ...b.clock, minutes: next };
  return true;
}

function bumpSets(session: Session, delta: number) {
  const blocks = session.blocks.filter(b => b.kind === 'main' && b.exercises.length);
  const ordered = delta > 0 ? blocks : [...blocks].reverse();
  for (const b of ordered) {
    for (const ex of b.exercises) {
      const floor = 1;
      const cap = delta > 0 ? 8 : floor;
      if (delta > 0 && ex.sets >= cap) continue;
      if (delta > 0 && session.items.find(i => i.exerciseId === ex.exerciseId)?.reasons.includes('LEGS_EASY')) continue;
      if (delta < 0 && ex.sets <= cap) continue;
      ex.sets += delta;
      if (delta > 0) ex.reps = [...ex.reps, ex.reps[ex.reps.length - 1] ?? 8];
      else ex.reps = ex.reps.slice(0, ex.sets);
      b.rounds = Math.max(1, ...b.exercises.map(e => e.sets));
      const item = session.items.find(i => i.exerciseId === ex.exerciseId);
      if (item) { item.sets = ex.sets; item.reps = ex.reps.slice(0, ex.sets); }
      return true;
    }
  }
  return false;
}

function grow(session: Session) {
  const fin = session.blocks.find(b => b.kind === 'finisher');
  if (fin && bumpClock(fin, 1, 4, metconCap(fin.formatId))) return true;
  const timed = session.blocks.find(b => b.kind === 'main' && (!b.exercises.length || TIMED.has(b.formatId)));
  if (bumpClock(timed, 1, 8, 85)) return true;
  if (bumpClock(session.blocks.find(b => b.kind === 'warmup'), 1, 4, 10)) return true;
  if (bumpClock(session.blocks.find(b => b.kind === 'cooldown'), 1, 2, 7)) return true;
  return bumpSets(session, 1);
}

function shrink(session: Session) {
  const fin = session.blocks.find(b => b.kind === 'finisher');
  if (fin && fin.clock.minutes > metconCap(fin.formatId)) { fin.clock.minutes = metconCap(fin.formatId); return true; }
  if (fin && bumpClock(fin, -1, 4, metconCap(fin.formatId))) return true;
  const timed = session.blocks.find(b => b.kind === 'main' && (!b.exercises.length || TIMED.has(b.formatId)));
  if (bumpClock(timed, -1, 8, 85)) return true;
  if (bumpClock(session.blocks.find(b => b.kind === 'cooldown'), -1, 2, 7)) return true;
  if (bumpClock(session.blocks.find(b => b.kind === 'warmup'), -1, 4, 10)) return true;
  return bumpSets(session, -1);
}

/** Put the leftover minute or two on the warm-up or cool-down so the total matches the chosen time. */
function landOnTarget(s: Session, target: number) {
  const flex = () => s.blocks.filter(b => b.kind === 'warmup' || b.kind === 'cooldown');
  for (let i = 0; i < 6; i++) {
    const delta = target - modelMinutes(s);
    if (Math.abs(delta) <= 1) return;
    const blocks = flex();
    const b = blocks[blocks.length - 1];
    if (!b) return;
    const floor = b.kind === 'warmup' ? 2 : 1;
    const next = Math.round((b.clock.minutes + delta) * 10) / 10;
    const clamped = Math.max(floor, Math.min(15, next));
    b.clock = { ...b.clock, minutes: clamped };
    if (Math.abs(clamped - next) > 0.05) {
      const other = blocks.find(x => x !== b);
      if (!other) return;
      const rest = target - modelMinutes(s);
      const n2 = Math.max(other.kind === 'warmup' ? 2 : 1, Math.min(15, Math.round((other.clock.minutes + rest) * 10) / 10));
      other.clock = { ...other.clock, minutes: n2 };
      return;
    }
  }
}

/** Move clocks and sets until the model sits inside the tolerance. Does not run after Start. */
export function fitSession(session: Session, target: number): Session {
  const s = structuredClone(session);
  const kind = s.code ?? (s.kind === 'wod' ? 'C' : 'S');
  const budget = blockBudget(kind, target);
  const warm = s.blocks.find(b => b.kind === 'warmup');
  const cool = s.blocks.find(b => b.kind === 'cooldown');
  const fin = s.blocks.find(b => b.kind === 'finisher');
  if (warm) warm.clock.minutes = Math.min(10, Math.max(4, Math.round(budget.warmup)));
  if (cool) cool.clock.minutes = Math.min(7, Math.max(2, Math.round(budget.cooldown)));
  if (fin) fin.clock.minutes = Math.min(metconCap(fin.formatId), Math.max(4, Math.round(budget.extra || fin.clock.minutes)));
  const timed = s.blocks.find(b => b.kind === 'main' && (!b.exercises.length || TIMED.has(b.formatId)));
  if (timed) timed.clock.minutes = Math.max(8, Math.round(budget.main));
  const before = modelMinutes(s);
  let movedDown = false;
  let movedUp = false;
  for (let i = 0; i < 240; i++) {
    const est = modelMinutes(s);
    if (withinDuration(est, target)) break;
    const changed = est < target ? grow(s) : shrink(s);
    if (!changed) break;
    if (est < target) movedUp = true;
    else movedDown = true;
  }
  if (movedDown && !s.reasons.includes('SHORTENED')) s.reasons.push('SHORTENED');
  if (movedUp && modelMinutes(s) > before + 0.4 && !s.reasons.includes('EXTENDED')) s.reasons.push('EXTENDED');
  for (const b of s.blocks) alignClock(b);
  landOnTarget(s, target);
  const est = modelMinutes(s);
  s.minutes = Math.abs(est - target) <= 1 ? target : Math.max(1, Math.round(est));
  if (s.finisher) {
    const finNow = s.blocks.find(b => b.kind === 'finisher');
    if (finNow) s.finisher.minutes = finNow.clock.minutes;
  }
  return s;
}
