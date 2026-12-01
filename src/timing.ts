import raw from './data/timing.json';
import type { BlockExercise, Session, WorkoutBlock } from './engine';

export interface FormatTiming { defaultMinutes: number; workSec?: number; restSec?: number; roundSec?: number }
export interface TimingFile {
  note: string;
  durationOptions: number[];
  defaultMinutes: number;
  tolerance: number;
  warmupSec: number;
  cooldownSec: number;
  setupSec: number;
  transitionSec: number;
  secPerRep: number;
  restSec: number;
  distanceSetSec: number;
  timeSetSec: number;
  formats: Record<string, FormatTiming>;
}

export const TIMING = raw as TimingFile;

function workSec(ex: BlockExercise, formatId: string) {
  const fmt = TIMING.formats[formatId];
  const perRep = fmt?.workSec ?? TIMING.secPerRep;
  if (ex.dose === 'reps') return ex.reps.reduce((a, r) => a + r, 0) * perRep;
  if (ex.dose === 'time') return (Number(ex.amount) || TIMING.timeSetSec) * Math.max(1, ex.sets);
  return TIMING.distanceSetSec * Math.max(1, ex.sets);
}

function blockSec(b: WorkoutBlock) {
  if (b.kind === 'warmup') return TIMING.warmupSec;
  if (b.kind === 'cooldown') return TIMING.cooldownSec;
  if (b.kind === 'finisher') {
    const mins = b.clock?.minutes || TIMING.formats[b.formatId]?.defaultMinutes || 10;
    return mins * 60;
  }
  return b.exercises.reduce((sum, ex) => {
    const rest = Math.max(0, ex.sets - 1) * (b.restSec ?? TIMING.formats[b.formatId]?.restSec ?? TIMING.restSec);
    return sum + TIMING.setupSec + workSec(ex, b.formatId) + rest + TIMING.transitionSec;
  }, 0);
}

/** Minutes this session is expected to take, from the placeholder timing model. */
export function estimateMinutes(session: Session) {
  const sec = session.blocks.reduce((a, b) => a + blockSec(b), 0);
  return sec / 60;
}

function sync(session: Session, id: string, sets: number, reps: number[]) {
  const item = session.items.find(i => i.exerciseId === id);
  if (item) { item.sets = sets; item.reps = reps.slice(0, sets); }
}

function mains(session: Session) {
  return session.blocks.filter(b => b.kind === 'main');
}

function shrink(session: Session) {
  const fin = session.blocks.find(b => b.kind === 'finisher');
  if (fin && fin.clock.minutes > 8) {
    fin.clock.minutes -= 1;
    if (session.finisher) session.finisher.minutes = fin.clock.minutes;
    return true;
  }
  const blocks = mains(session);
  for (let i = blocks.length - 1; i >= 0; i--) {
    const ex = [...blocks[i].exercises].reverse().find(e => e.sets > 2);
    if (!ex) continue;
    ex.sets -= 1;
    ex.reps = ex.reps.slice(0, ex.sets);
    blocks[i].rounds = Math.max(...blocks[i].exercises.map(e => e.sets));
    sync(session, ex.exerciseId, ex.sets, ex.reps);
    return true;
  }
  for (let i = blocks.length - 1; i >= 0; i--) {
    if (blocks[i].exercises.length > 1) {
      const ex = blocks[i].exercises.pop()!;
      session.items = session.items.filter(it => it.exerciseId !== ex.exerciseId);
      return true;
    }
    if (blocks.length > 1 && !session.items.find(it => it.exerciseId === blocks[i].exercises[0]?.exerciseId)?.anchor) {
      const ex = blocks[i].exercises[0];
      session.blocks = session.blocks.filter(b => b !== blocks[i]);
      if (ex) session.items = session.items.filter(it => it.exerciseId !== ex.exerciseId);
      return true;
    }
  }
  return false;
}

function grow(session: Session, target: number) {
  const fin = session.blocks.find(b => b.kind === 'finisher');
  if (fin && fin.clock.minutes < target - 4) {
    fin.clock.minutes += 1;
    if (session.finisher) session.finisher.minutes = fin.clock.minutes;
    return true;
  }
  const blocks = mains(session);
  for (const b of [...blocks].reverse()) {
    const ex = b.exercises.find(e => e.sets < 5) ?? b.exercises[0];
    if (!ex || ex.sets >= 6) continue;
    ex.sets += 1;
    ex.reps = [...ex.reps, ex.reps[ex.reps.length - 1] ?? 8];
    b.rounds = Math.max(...b.exercises.map(e => e.sets));
    sync(session, ex.exerciseId, ex.sets, ex.reps);
    return true;
  }
  return false;
}

/** Duration changes apply only before Start. A started session is returned untouched. */
export function reshapeDuration(session: Session, minutes: number, startedAt?: number): Session {
  if (startedAt) return session;
  const target = TIMING.durationOptions.includes(minutes) ? minutes : session.minutes;
  return fitToDuration(session, target);
}

/** Add or drop sets, rounds and moves until the estimate sits within the tolerance of `target` minutes. */
export function fitToDuration(session: Session, target: number): Session {
  const s = structuredClone(session);
  const low = target * (1 - TIMING.tolerance);
  const high = target * (1 + TIMING.tolerance);
  for (let i = 0; i < 80 && estimateMinutes(s) > high; i++) if (!shrink(s)) break;
  for (let i = 0; i < 80 && estimateMinutes(s) < low; i++) if (!grow(s, target)) break;
  s.minutes = Math.max(1, Math.round(estimateMinutes(s)));
  return s;
}
