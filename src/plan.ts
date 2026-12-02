import {
  DATA, addDays, clockFor, daysBetween, describeFormat, eli, ensureWarmup, exById, isEligible, ownedEquipment, snapToBag, startEliMax, weekStart,
  type AppState, type BlockExercise, type Data, type Exercise, type ItemResult, type Load, type Profile, type Session, type SessionItem, type Units, type WorkoutBlock,
} from './engine';
import { coachNote } from './engine/coach';
import { orderExercises } from './muscles';
import { fitToDuration } from './timing';

export interface SetMark { reps: number; weight: number; logged: boolean }
export type RepStyle = 'straight' | 'pyramid' | 'reverse';

export const exKey = (blockId: string, ei: number) => `${blockId}:${ei}`;
export const setKey = (blockId: string, ei: number, set: number) => `${blockId}:${ei}:${set}`;

export function parseKey(key: string | undefined): { blockId: string; ei: number } | null {
  if (!key) return null;
  const i = key.lastIndexOf(':');
  if (i < 0) return null;
  const ei = Number(key.slice(i + 1));
  if (Number.isNaN(ei)) return null;
  return { blockId: key.slice(0, i), ei };
}

export function findEx(session: Session, key: string | undefined) {
  const p = parseKey(key);
  if (!p) return null;
  const bi = session.blocks.findIndex(b => b.id === p.blockId);
  if (bi < 0) return null;
  const ex = session.blocks[bi].exercises[p.ei];
  if (!ex) return null;
  return { bi, ei: p.ei, block: session.blocks[bi], ex };
}

export function firstWorkKey(session: Session) {
  for (const b of session.blocks) {
    if (b.kind === 'warmup' || b.kind === 'cooldown' || !b.exercises.length) continue;
    return exKey(b.id, 0);
  }
  const any = session.blocks.find(b => b.exercises.length);
  return any ? exKey(any.id, 0) : '';
}

const MUSCLE: Record<string, Record<string, number>> = {
  squat: { Quads: 1, Glutes: 0.6 },
  lunge: { Quads: 1, Glutes: 0.5 },
  hinge: { Hamstrings: 1, Glutes: 0.7 },
  pull: { Back: 1, Arms: 0.6 },
  hpress: { Shoulders: 1, Arms: 0.4 },
  vpress: { Shoulders: 1, Arms: 0.35 },
  shoulder: { Shoulders: 1 },
  carry: { Core: 0.8, Back: 0.45 },
  core: { Core: 1 },
  locomotion: { Engine: 1, Quads: 0.35 },
  power: { Engine: 0.7, Quads: 0.4, Back: 0.3 },
  complex: { Engine: 0.5, Core: 0.4, Back: 0.3 },
};

export const MUSCLE_ORDER = ['Quads', 'Hamstrings', 'Glutes', 'Back', 'Shoulders', 'Arms', 'Core', 'Engine'];

export function patternMuscles(pattern: string) {
  return MUSCLE[pattern] ?? { Engine: 0.5 };
}

export function muscleZone(name: string) {
  if (name === 'Quads' || name === 'Hamstrings' || name === 'Glutes') return 'legs';
  if (name === 'Back') return 'back';
  if (name === 'Shoulders') return 'shoulders';
  if (name === 'Arms') return 'arms';
  if (name === 'Core') return 'core';
  return 'full';
}

export function sessionMuscles(session: Session) {
  const acc: Record<string, number> = {};
  const work = session.blocks.filter(b => b.kind === 'main' || b.kind === 'finisher');
  const source = work.some(b => b.exercises.length) ? work : session.blocks;
  for (const b of source) for (const ex of b.exercises) {
    const lib = exById(DATA, ex.exerciseId);
    const pat = lib?.pattern ?? '';
    for (const [m, w] of Object.entries(patternMuscles(pat))) acc[m] = (acc[m] ?? 0) + w * Math.max(1, ex.sets);
  }
  const total = Object.values(acc).reduce((a, b) => a + b, 0) || 1;
  return Object.entries(acc).sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, pct: Math.round(100 * n / total), n }));
}

export function muscleLine(session: Session, n = 4) {
  const top = sessionMuscles(session).slice(0, n).map(m => m.name);
  return top.length ? top.join(', ') : 'Full body';
}

export function countWork(session: Session) {
  let exercises = 0, warm = 0, sets = 0;
  for (const b of session.blocks) {
    if (b.kind === 'cooldown') continue;
    for (const ex of b.exercises) {
      if (b.kind === 'warmup') warm++;
      else { exercises++; sets += ex.sets; }
    }
  }
  return { exercises, warm, sets };
}

/** One muted line under a move: `4 × 10/9/8 · 60 lb`. A written amount wins over the raw reps. */
export function doseLine(ex: { sets: number; reps: number[]; dose: string; amount?: number | string; load?: { weight: number } }, units: string) {
  if (typeof ex.amount === 'string' && ex.amount.trim()) {
    const parts = doseParts(ex);
    return parts.load ? `${parts.work} · ${parts.load} ${units}` : parts.work;
  }
  let work: string;
  if (ex.dose === 'distance') work = `${typeof ex.amount === 'number' ? ex.amount : 20} m`;
  else if (ex.dose === 'time') work = `${typeof ex.amount === 'number' ? ex.amount : 30} s`;
  else {
    const r = ex.reps.length ? ex.reps : [8];
    work = r.every(n => n === r[0]) ? String(r[0]) : r.join('/');
  }
  const body = ex.sets > 1 ? `${ex.sets} × ${work}` : work;
  return ex.load?.weight ? `${body} · ${ex.load.weight} ${units}` : body;
}

/** A workout opened early is saved on the day it was actually done. */
export function clampSessionDate(planned: string | undefined, today: string) {
  if (!planned || planned > today) return today;
  return planned;
}

export function friendlyDate(iso: string) {
  const day = iso.slice(0, 10);
  const d = new Date(`${day}T12:00:00`);
  if (Number.isNaN(d.getTime())) return day;
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

/** Under a minute stays in seconds. Longer efforts stay in minutes. */
export function fmtDuration(seconds?: number | null, minutes?: number | null) {
  if (seconds != null && seconds > 0 && seconds < 60) return fmtElapsed(seconds);
  if (seconds != null && seconds >= 60) return `${Math.max(1, Math.round(seconds / 60))} min`;
  if (minutes != null && minutes > 0) return `${minutes} min`;
  return '';
}

export function loggedMoveCount(entry: { results?: { repsDone?: number[] }[] }) {
  return (entry.results ?? []).filter(r => (r.repsDone?.length ?? 0) > 0).length;
}

export function blockShape(session: Session) {
  return session.blocks.map(b => `${b.kind}:${b.formatId}:${b.exercises.map(e => e.exerciseId).join(',')}`).join('|');
}

export function freshIds(state: AppState, session: Session) {
  const seen = new Set<string>();
  for (const l of state.log) for (const i of l.session?.items ?? []) seen.add(i.exerciseId);
  const ids = new Set<string>();
  for (const b of session.blocks) {
    if (b.kind === 'warmup' || b.kind === 'cooldown') continue;
    for (const ex of b.exercises) if (!seen.has(ex.exerciseId)) ids.add(ex.exerciseId);
  }
  return ids;
}

/** Summary line for one move: distance and load, not a fake rep pair. */
export function workLine(item: { dose: string; reps: number[]; amount?: number | string; load?: { weight: number } }, done: number[] | null, units: string) {
  const load = item.load ? `${item.load.weight} ${units}` : '';
  const amount = typeof item.amount === 'number' ? item.amount : undefined;
  const work = item.dose === 'distance' ? `${amount ?? 40} m` : item.dose === 'time' ? `${amount ?? 30} s` : (done ?? item.reps).join('-');
  return load ? `${work} · ${load}` : work;
}

export function loggedBlurb(log: { finisherScore?: string; distanceM?: number; seconds?: number; sets?: number; offplan?: { minutes?: number }; session?: { minutes?: number; items?: unknown[] } } | undefined, units: Units) {
  if (!log) return '';
  if (log.seconds != null && log.seconds < 60) return fmtElapsed(log.seconds);
  if (log.finisherScore) return log.finisherScore;
  if (log.distanceM && log.distanceM > 0) {
    const n = log.distanceM / (units === 'kg' ? 1000 : 1609.344);
    return `${n.toFixed(2)} ${units === 'kg' ? 'km' : 'mi'}`;
  }
  const sets = log.sets ?? 0;
  if (sets > 0 && (log.session?.items?.length ?? 0) > 0) return `${sets} logged`;
  const mins = log.offplan?.minutes || log.session?.minutes;
  if (mins) return `${mins} min`;
  return 'Logged';
}

export function repLabel(ex: BlockExercise) {
  const d = doseParts(ex);
  return ex.dose === 'reps' ? `${ex.sets} × ${d.work.replace(' reps', '')}` : `${d.sets} · ${d.work}`;
}

/** Big prescription: set count separate from the work (reps, metres, or seconds). */
export function doseParts(ex: { sets: number; reps: number[]; dose: string; amount?: number | string; load?: { weight: number } }) {
  const load = ex.load ? String(ex.load.weight) : '';
  if (typeof ex.amount === 'string' && ex.amount.trim()) {
    return { sets: ex.sets > 1 ? `${ex.sets} sets` : '', work: ex.amount.trim(), load };
  }
  const sets = `${ex.sets} set${ex.sets === 1 ? '' : 's'}`;
  let work: string;
  if (ex.dose === 'distance') work = `${ex.amount ?? 20} m`;
  else if (ex.dose === 'time') work = `${ex.amount ?? 30} s`;
  else {
    const r = ex.reps.length ? ex.reps : [8];
    work = `${r.every(x => x === r[0]) ? r[0] : r.join('/')} reps`;
  }
  return { sets, work, load };
}

/** Set chips that start a rest belong on straight sets and supersets only. */
/** A timed finisher opens on its ready screen. Strength-to-strength still rests. */
export function beforeFinisher(metcon: boolean): 'ready' | 'rest' {
  return metcon ? 'ready' : 'rest';
}

export function showsSetChips(block: { kind: string; formatId: string }) {
  return block.kind === 'main' && (block.formatId === 'strength' || block.formatId === 'superset');
}

export function blockHead(block: { kind: string; formatId: string; formatName: string; exercises: unknown[] }) {
  if (block.kind === 'warmup') return 'Warm-up';
  if (block.exercises.length > 1 && (block.formatId === 'strength' || block.formatId === 'superset')) return 'Superset';
  if (block.formatId === 'strength') return 'Strength';
  if (block.kind === 'finisher') return 'Finisher';
  return 'Finisher';
}

const METCON_IDS = new Set(['amrap', 'emom', 'e2mom', 'fortime', 'chipper', 'tabata', 'intervals', 'deathby', 'density', 'ladder', 'racesim', 'ruckhybrid', 'complex']);

export type PartKind = 'warmup' | 'strength' | 'superset' | 'finisher' | 'cooldown';

export interface SessionPart {
  kind: PartKind;
  title: string;
  instruction: string;
  /** Small format name, never the section title. */
  hint: string;
  metcon: boolean;
  blocks: { block: WorkoutBlock; bi: number }[];
}

function restClock(sec?: number) {
  const s = sec && sec > 0 ? sec : 90;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function kindOf(block: WorkoutBlock): PartKind {
  if (block.kind === 'warmup') return 'warmup';
  if (block.kind === 'cooldown') return 'cooldown';
  if (block.kind === 'finisher' || METCON_IDS.has(block.formatId)) return 'finisher';
  if (block.formatId === 'superset' || block.exercises.length > 1) return 'superset';
  return 'strength';
}

function partCopy(kind: PartKind, blocks: { block: WorkoutBlock }[]): { instruction: string; hint: string } {
  const b = blocks[0]?.block;
  const rest = restClock(b?.restSec);
  if (kind === 'warmup') return { instruction: 'Easy pace through the list. Get warm, not tired.', hint: '' };
  if (kind === 'cooldown') return { instruction: 'Walk easy until your breathing settles.', hint: '' };
  if (kind === 'strength') return { instruction: `Do all sets of each move, rest ${rest} between sets.`, hint: '' };
  if (kind === 'superset') {
    const rounds = Math.max(1, ...blocks.flatMap(x => x.block.exercises.map(e => e.sets)));
    return { instruction: `Do these back to back, rest ${rest} after each pair, ${rounds} rounds.`, hint: '' };
  }
  const c = b?.clock;
  const mins = Math.round(c?.minutes || b?.restSec || 10);
  const name = (b?.formatName || '').replace(/\(.*\)/, '').trim();
  if (c?.mode === 'amrap' || b?.formatId === 'amrap') return { instruction: `${mins} min: as many rounds as you can of the moves below`, hint: 'AMRAP' };
  if (c?.mode === 'emom' || b?.formatId === 'emom' || b?.formatId === 'e2mom') {
    const every = (c?.window ?? 60) >= 120 ? `Every ${(c?.window ?? 120) / 60} minutes` : 'Every minute on the minute';
    return { instruction: `${every} for ${mins} min`, hint: name || 'EMOM' };
  }
  if (c?.mode === 'tabata' || b?.formatId === 'tabata') return { instruction: `${c?.rounds ?? 8} rounds of ${c?.work ?? 20}s work and ${c?.rest ?? 10}s rest.`, hint: 'Tabata' };
  if (c?.mode === 'interval') return { instruction: `${c?.rounds ?? 6} rounds of ${c?.work ?? 30}s hard and ${c?.rest ?? 60}s easy.`, hint: 'Intervals' };
  return { instruction: `For time, cap ${mins} min`, hint: name && !/for time/i.test(name) ? name : '' };
}

/** Warm-up, then up to a few work parts, then cool-down. Consecutive straight sets share one part. */
export function sessionParts(session: { blocks: WorkoutBlock[] }): SessionPart[] {
  const grouped: { kind: PartKind; blocks: { block: WorkoutBlock; bi: number }[] }[] = [];
  session.blocks.forEach((block, bi) => {
    const kind = kindOf(block);
    const last = grouped[grouped.length - 1];
    const merge = last && last.kind === kind && (kind === 'strength' || kind === 'warmup' || kind === 'superset');
    if (merge) last.blocks.push({ block, bi });
    else grouped.push({ kind, blocks: [{ block, bi }] });
  });
  let n = 0;
  return grouped.map(g => {
    const work = g.kind === 'strength' || g.kind === 'superset' || g.kind === 'finisher';
    if (work) n += 1;
    const label = g.kind === 'strength' ? 'Strength' : g.kind === 'superset' ? 'Superset' : 'Finisher';
    const copy = partCopy(g.kind, g.blocks);
    return {
      kind: g.kind,
      title: g.kind === 'warmup' ? 'Warm-up' : g.kind === 'cooldown' ? 'Cool-down' : `Part ${n} · ${label}`,
      instruction: copy.instruction,
      hint: copy.hint,
      metcon: g.kind === 'finisher',
      blocks: g.blocks,
    };
  });
}

export function hms(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

/** Under a minute stays in seconds. Longer times are m:ss, not a rounded minute. */
export function fmtElapsed(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m < 60) return `${m}:${String(r).padStart(2, '0')}`;
  return hms(s);
}

export function weekday(date: string) {
  return new Date(date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long' });
}

export function kgOf(weight: number, units: Units) { return units === 'kg' ? weight : weight / 2.20462; }

export function kcalFor(minutes: number, bodyweight: number, units: Units, kind: 'strength' | 'run' | 'jog' | 'ruck' | 'hiit' = 'strength') {
  const met = kind === 'run' ? 9.8 : kind === 'jog' ? 7 : kind === 'ruck' ? 8 : kind === 'hiit' ? 10 : 6;
  return Math.max(0, Math.round(met * kgOf(bodyweight, units) * (Math.max(0, minutes) / 60)));
}

export function xpFor(sets: number, volume: number, minutes: number) {
  if (sets <= 0 && minutes <= 0) return 0;
  return Math.round(sets * 15 + volume / 80 + minutes);
}

export function levelFromXp(xp: number) {
  let level = 1, need = 200, left = Math.max(0, xp);
  while (left >= need && level < 99) { left -= need; level++; need = Math.round(need * 1.22); }
  return { level, into: left, need };
}

export function totalXp(state: AppState) {
  return state.log.reduce((a, l) => a + (l.xp ?? ((l.kind === 'offplan' ? (l.offplan?.minutes ?? 0) : 0) + (l.results?.length ?? 0) * 15)), 0);
}

export function weekDates(date: string) {
  const ws = weekStart(date);
  return Array.from({ length: 7 }, (_, i) => addDays(ws, i));
}

export function logsThisWeek(state: AppState, date: string) {
  const days = new Set(weekDates(date));
  return state.log.filter(l => days.has(l.date.slice(0, 10)));
}

export function trainedDays(state: AppState, date: string) {
  return new Set(logsThisWeek(state, date).map(l => l.date)).size;
}

export function streakWeeks(state: AppState, date: string) {
  let n = 0;
  let cursor = date;
  for (let i = 0; i < 52; i++) {
    const days = new Set(weekDates(cursor));
    const hit = state.log.some(l => days.has(l.date));
    if (!hit) break;
    n++;
    cursor = addDays(weekStart(cursor), -1);
  }
  return n;
}

export function readinessScore(state: AppState, date: string) {
  const day = date.slice(0, 10);
  if (state.log.some(l => l.date.slice(0, 10) === day)) return { score: 68, label: 'Already trained' };
  const sessions = state.log.filter(l => l.kind === 'session' && l.date.slice(0, 10) < day).sort((a, b) => b.date.localeCompare(a.date));
  const last = sessions[0];
  if (!last) return { score: 88, label: 'Ready to train' };
  const gap = daysBetween(last.date.slice(0, 10), day);
  if (gap <= 0) return { score: 84, label: 'Ready to train' };
  if (gap >= 6) return { score: 90, label: 'Ready to train' };
  const hard = (last.results ?? []).filter(r => r.rating === 'hard').length;
  const denom = Math.max(1, last.results?.length ?? 1);
  if (gap === 1 && hard / denom > 0.5) return { score: 56, label: 'Go easier today' };
  if (gap === 1) return { score: 76, label: 'Ready to train' };
  return { score: 84, label: 'Ready to train' };
}

export function setsByMuscle(state: AppState, date: string) {
  const acc: Record<string, number> = {};
  for (const m of MUSCLE_ORDER) acc[m] = 0;
  for (const l of logsThisWeek(state, date)) {
    if (l.kind === 'offplan') { acc.Engine += 1; continue; }
    const credited = (l.results ?? []).filter(r => (r.repsDone?.length ?? 0) > 0);
    for (const res of credited.length ? credited : []) {
      const sets = res.repsDone?.length ?? 0;
      const pat = exById(DATA, res.exerciseId)?.pattern ?? '';
      for (const [m, w] of Object.entries(patternMuscles(pat))) acc[m] = (acc[m] ?? 0) + w * sets;
    }
  }
  return MUSCLE_ORDER.map(name => ({ name, sets: Math.round(acc[name] ?? 0) }));
}

export function historyFor(state: AppState, exerciseId: string) {
  const rows: { date: string; weight?: number; reps: number[]; rating?: string }[] = [];
  for (const l of state.log) {
    const item = l.session?.items.find(i => i.exerciseId === exerciseId);
    const res = l.results?.find(r => r.exerciseId === exerciseId);
    const reps = loggedReps(res?.repsDone);
    if (!reps) continue;
    rows.push({ date: l.date, weight: item?.load?.weight, reps, rating: res?.rating });
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date));
}

export function defaultMark(ex: BlockExercise, setIndex: number, dropWeight?: number): SetMark {
  const reps = ex.dose === 'reps' ? (ex.reps[setIndex] ?? ex.reps[0] ?? 8) : (typeof ex.amount === 'number' ? ex.amount : 1);
  const weight = dropWeight ?? ex.load?.weight ?? 0;
  return { reps, weight, logged: false };
}

export function tally(session: Session, marks: Record<string, SetMark> = {}) {
  let volume = 0, logged = 0, planned = 0;
  for (const b of session.blocks) {
    if (!showsSetChips(b)) continue;
    b.exercises.forEach((ex, ei) => {
      for (let i = 0; i < ex.sets; i++) {
        planned++;
        const m = marks[setKey(b.id, ei, i)];
        if (!m?.logged) continue;
        logged++;
        const reps = ex.dose === 'reps' ? (Number(m.reps) || 0) : 1;
        volume += (Number(m.weight) || 0) * reps;
      }
    });
  }
  return { volume: Math.round(volume), logged, planned };
}

/** Reps that were actually logged. Planned reps are not a result. */
export function loggedReps(repsDone: number[] | undefined): number[] | null {
  return repsDone?.length ? repsDone : null;
}

export function resultsFrom(session: Session, marks: Record<string, SetMark>, prev: Record<string, ItemResult>): ItemResult[] {
  const out: ItemResult[] = [];
  for (const item of session.items) {
    let repsDone: number[] = [];
    for (const b of session.blocks) b.exercises.forEach((ex, ei) => {
      if (ex.exerciseId !== item.exerciseId || b.kind === 'warmup') return;
      const got: number[] = [];
      for (let i = 0; i < ex.sets; i++) {
        const m = marks[setKey(b.id, ei, i)];
        if (m?.logged) got.push(ex.dose === 'reps' ? Number(m.reps) || 0 : (ex.reps[i] ?? 1));
      }
      if (got.length) repsDone = got;
    });
    if (!repsDone.length) continue;
    const old = prev[item.exerciseId];
    out.push({ exerciseId: item.exerciseId, ladder: item.ladder, repsDone, rating: old?.rating, pain: old?.pain, deload: session.deload });
  }
  return out;
}

export function styleReps(n: number, top: number, style: RepStyle): number[] {
  const t = Math.max(3, Math.round(top) || 8);
  const count = Math.max(1, n);
  if (style === 'straight') return Array(count).fill(t);
  if (style === 'reverse') return Array.from({ length: count }, (_, i) => Math.max(3, t - i * 2));
  return Array.from({ length: count }, (_, i) => {
    const dist = Math.abs(i - (count - 1) / 2);
    return Math.max(3, t - Math.round(dist * 2));
  });
}

export function heavySingle(weight: number, reps: number) {
  if (!weight || !reps) return 0;
  return Math.round(weight * (1 + reps / 30));
}

export function prescribe(d: Data, p: Profile, st: AppState, ex: Exercise) {
  const ps = st.patterns[ex.ladder];
  const sets = Math.min(6, Math.max(2, ps?.reps?.length || 3));
  let reps = ps?.reps?.length
    ? Array.from({ length: sets }, (_, i) => ps.reps[Math.min(i, ps.reps.length - 1)])
    : Array(sets).fill(ex.dose === 'reps' ? 8 : 1);
  if (ex.dose !== 'reps') reps = Array(sets).fill(1);
  let load: Load | undefined;
  let effort: number | undefined;
  if (ex.usesBag && p.bodyweight > 0) {
    const target = ps?.lastEli ?? startEliMax(p);
    const snapped = snapToBag(ex, target, p, d.factors);
    if (snapped) { load = snapped.load; effort = snapped.eli; }
  }
  const amount = ex.dose === 'distance' ? 40 : ex.dose === 'time' ? 30 : undefined;
  return { sets, reps: reps.slice(0, sets), load, eli: effort, amount };
}

function refresh(b: WorkoutBlock) {
  if (b.kind === 'warmup' || b.kind === 'cooldown' || !b.exercises.length) return;
  const info = describeFormat(b.formatId, b.clock, b.exercises.length, b.rounds, b.restSec);
  b.formatName = info.name;
  b.summary = info.summary;
  b.howTo = info.howTo;
}

function reindex(session: Session): Session {
  const letters = 'ABCDEFGH';
  let n = 0;
  const used = new Set<SessionItem>();
  const items: SessionItem[] = [];
  for (const b of session.blocks) {
    if (b.kind !== 'main') continue;
    const L = letters[n] ?? 'X';
    n++;
    if (b.exercises.length > 1 && b.formatId === 'strength') b.formatId = 'superset';
    const anchor = b.exercises.some(ex => session.items.find(i => i.exerciseId === ex.exerciseId)?.anchor);
    if (b.exercises.length > 1) b.title = `${L} · Superset`;
    else b.title = `${L} · ${anchor ? 'Main lift' : 'Lift'}`;
    b.rounds = Math.max(1, ...b.exercises.map(e => e.sets));
    b.exercises.forEach((ex, ei) => {
      ex.tag = b.exercises.length > 1 ? `A${ei + 1}` : undefined;
      const prev = session.items.find(i => i.exerciseId === ex.exerciseId && !used.has(i));
      const item: SessionItem = prev
        ? { ...prev, name: ex.name, sets: ex.sets, reps: [...ex.reps], load: ex.load, dose: ex.dose, amount: typeof ex.amount === 'number' ? ex.amount : prev.amount }
        : { slot: 'extra', exerciseId: ex.exerciseId, name: ex.name, ladder: exById(DATA, ex.exerciseId)?.ladder ?? ex.exerciseId, sets: ex.sets, reps: [...ex.reps], dose: ex.dose, load: ex.load, amount: typeof ex.amount === 'number' ? ex.amount : undefined, reasons: [], anchor: false };
      if (prev) used.add(prev);
      ex.itemIdx = items.length;
      items.push(item);
    });
    refresh(b);
  }
  if (items[0]) items[0].anchor = items.length === 1 ? true : items[0].anchor;
  session.items = items;
  return session;
}

export function moveRow(session: Session, from: number, to: number): Session {
  const s = structuredClone(session);
  const rows: BlockExercise[] = [];
  const counts: number[] = [];
  for (const b of s.blocks) {
    if (b.kind === 'cooldown') continue;
    counts.push(b.exercises.length);
    rows.push(...b.exercises);
  }
  if (from < 0 || to < 0 || from >= rows.length || to >= rows.length || from === to) return s;
  const [row] = rows.splice(from, 1);
  rows.splice(to, 0, row);
  let k = 0;
  let ci = 0;
  for (const b of s.blocks) {
    if (b.kind === 'cooldown') continue;
    const n = counts[ci++];
    b.exercises = rows.slice(k, k + n);
    k += n;
  }
  return reindex(s);
}

export function removeAt(session: Session, bi: number, ei: number): Session {
  const s = structuredClone(session);
  const block = s.blocks[bi];
  if (!block) return s;
  const [ex] = block.exercises.splice(ei, 1);
  if (ex && s.finisher) s.finisher.items = s.finisher.items.filter(i => i.exerciseId !== ex.exerciseId);
  if (!block.exercises.length && block.kind !== 'warmup') s.blocks.splice(bi, 1);
  if (ex) s.items = s.items.filter(i => i.exerciseId !== ex.exerciseId);
  return reindex(s);
}

export function replaceAt(d: Data, p: Profile, st: AppState, session: Session, bi: number, ei: number, next: Exercise): Session {
  const s = structuredClone(session);
  const slot = s.blocks[bi]?.exercises[ei];
  if (!slot) return s;
  const oldId = slot.exerciseId;
  const pr = prescribe(d, p, st, next);
  slot.exerciseId = next.id;
  slot.name = next.name;
  slot.cue = next.cue;
  slot.dose = next.dose;
  slot.load = pr.load;
  slot.amount = pr.amount;
  slot.reps = pr.reps.slice(0, slot.sets);
  while (slot.reps.length < slot.sets) slot.reps.push(slot.reps[slot.reps.length - 1] ?? 8);
  const item = s.items.find(i => i.exerciseId === oldId);
  if (item) {
    item.exerciseId = next.id; item.name = next.name; item.ladder = next.ladder; item.load = pr.load; item.eli = pr.eli;
    item.dose = next.dose; item.reps = [...slot.reps]; item.sets = slot.sets; item.amount = pr.amount;
  }
  const fin = s.finisher?.items.find(i => i.exerciseId === oldId);
  if (fin) { fin.exerciseId = next.id; fin.name = next.name; fin.load = pr.load; }
  return reindex(s);
}

/** Where Log Set goes next. Rest waits until the last move of a straight set or a pair. */
export function nextAfterLog(count: number, ei: number, setIndex: number, sets: number[]): { nextEi: number; rest: boolean; done: boolean } {
  const paired = count > 1;
  const last = ei >= count - 1;
  const moreRounds = sets.some(n => setIndex + 1 < n);
  if (!paired) return { nextEi: ei, rest: true, done: setIndex + 1 >= (sets[ei] ?? 1) };
  if (!last) return { nextEi: ei + 1, rest: false, done: false };
  return { nextEi: moreRounds ? 0 : ei, rest: true, done: !moreRounds };
}

export function setBlockRest(session: Session, bi: number, sec: number): Session {
  const s = structuredClone(session);
  const b = s.blocks[bi];
  if (!b) return s;
  b.restSec = Math.max(0, Math.round(sec));
  if (b.clock?.mode === 'rest') b.clock = { ...b.clock, minutes: b.restSec / 60 };
  return s;
}

export function setExerciseWeight(session: Session, bi: number, ei: number, weight: number, index = 0): Session {
  const s = structuredClone(session);
  const ex = s.blocks[bi]?.exercises[ei];
  if (!ex) return s;
  const w = Math.max(0, Math.round(weight));
  const weights = ex.setWeights?.length ? [...ex.setWeights] : Array.from({ length: ex.sets }, () => ex.load?.weight ?? 0);
  while (weights.length < ex.sets) weights.push(ex.load?.weight ?? 0);
  weights[index] = w;
  ex.setWeights = weights;
  return s;
}

export function setSetReps(session: Session, bi: number, ei: number, index: number, reps: number): Session {
  const s = structuredClone(session);
  const ex = s.blocks[bi]?.exercises[ei];
  if (!ex) return s;
  while (ex.reps.length < ex.sets) ex.reps.push(ex.reps[ex.reps.length - 1] ?? 8);
  ex.reps[index] = Math.max(0, Math.round(reps));
  return reindex(s);
}

export function removeSetAt(session: Session, bi: number, ei: number, index: number): Session {
  const s = structuredClone(session);
  const ex = s.blocks[bi]?.exercises[ei];
  if (!ex || ex.sets <= 1) return s;
  ex.reps.splice(index, 1);
  ex.sets = Math.max(1, ex.reps.length);
  return reindex(s);
}

export function setSets(session: Session, bi: number, ei: number, sets: number): Session {
  const s = structuredClone(session);
  const ex = s.blocks[bi]?.exercises[ei];
  if (!ex) return s;
  const n = Math.max(1, Math.min(12, Math.round(sets)));
  const base = ex.reps[0] ?? 8;
  ex.sets = n;
  ex.reps = Array.from({ length: n }, (_, i) => ex.reps[i] ?? base);
  return reindex(s);
}

export function applyStyle(session: Session, bi: number, ei: number, style: RepStyle): Session {
  const s = structuredClone(session);
  const ex = s.blocks[bi]?.exercises[ei];
  if (!ex) return s;
  const top = Math.max(...ex.reps, 8);
  ex.reps = styleReps(ex.sets, top, style);
  return reindex(s);
}

export function setRepTarget(session: Session, bi: number, ei: number, reps: number): Session {
  const s = structuredClone(session);
  const ex = s.blocks[bi]?.exercises[ei];
  if (!ex) return s;
  const n = Math.max(1, Math.round(reps) || 8);
  ex.reps = Array(ex.sets).fill(n);
  return reindex(s);
}

export function supersetWithNeighbor(session: Session, bi: number, ei: number): Session {
  const s = structuredClone(session);
  const rows: { bi: number; ei: number }[] = [];
  s.blocks.forEach((b, i) => {
    if (b.kind === 'warmup' || b.kind === 'cooldown') return;
    b.exercises.forEach((_, j) => rows.push({ bi: i, ei: j }));
  });
  const idx = rows.findIndex(r => r.bi === bi && r.ei === ei);
  if (idx < 0) return s;
  const neighbor = rows[idx + 1] ?? rows[idx - 1];
  if (!neighbor || neighbor.bi === bi) return s;
  const [ex] = s.blocks[bi].exercises.splice(ei, 1);
  if (!ex) return s;
  s.blocks[neighbor.bi].exercises.push(ex);
  s.blocks[neighbor.bi].formatId = 'superset';
  if (!s.blocks[bi].exercises.length) s.blocks.splice(bi, 1);
  return reindex(s);
}

export function setExerciseLoad(d: Data, p: Profile, session: Session, bi: number, ei: number, load: Load | undefined): Session {
  const s = structuredClone(session);
  const ex = s.blocks[bi]?.exercises[ei];
  if (!ex) return s;
  ex.load = load;
  const item = s.items.find(i => i.exerciseId === ex.exerciseId);
  const lib = exById(d, ex.exerciseId);
  if (item) {
    item.load = load;
    if (lib && load && p.bodyweight > 0) {
      try { item.eli = eli(lib, load.weight, p.bodyweight, load.handles, d.factors); } catch { /* keep previous */ }
    }
  }
  return s;
}

export function addExercise(d: Data, p: Profile, st: AppState, session: Session, exercise: Exercise): Session {
  const s = structuredClone(session);
  if (s.blocks.some(b => b.exercises.some(e => e.exerciseId === exercise.id))) return s;
  const pr = prescribe(d, p, st, exercise);
  const be: BlockExercise = { exerciseId: exercise.id, name: exercise.name, sets: pr.sets, reps: pr.reps, dose: exercise.dose, amount: pr.amount, load: pr.load, cue: exercise.cue };
  let i = 1;
  while (s.blocks.some(b => b.id === `main${i}`)) i++;
  const rest = p.restAccessory ?? d.engine.rest?.accessory ?? 90;
  const clock = { mode: 'rest' as const, minutes: rest / 60 };
  const block: WorkoutBlock = {
    id: `main${i}`, kind: 'main', title: 'Lift', formatId: 'strength', formatName: 'Straight sets', summary: '', howTo: [],
    clock, restSec: rest, rounds: pr.sets, exercises: [be],
  };
  const cd = s.blocks.findIndex(b => b.kind === 'cooldown');
  s.blocks.splice(cd < 0 ? s.blocks.length : cd, 0, block);
  s.items.push({ slot: 'extra', exerciseId: exercise.id, name: exercise.name, ladder: exercise.ladder, load: pr.load, eli: pr.eli, sets: pr.sets, reps: [...pr.reps], dose: exercise.dose, amount: pr.amount, reasons: [], anchor: false });
  return reindex(s);
}

function strengthBlock(id: string, title: string, exercises: BlockExercise[], rest: number): WorkoutBlock {
  const clock = { mode: 'rest' as const, minutes: rest / 60 };
  const rounds = Math.max(...exercises.map(e => e.sets));
  const info = describeFormat(exercises.length > 1 ? 'superset' : 'strength', clock, exercises.length, rounds, rest);
  return { id, kind: 'main', title, formatId: exercises.length > 1 ? 'superset' : 'strength', formatName: info.name, summary: info.summary, howTo: info.howTo, clock, restSec: rest, rounds, exercises };
}

export function sessionFromPicks(d: Data, p: Profile, st: AppState, date: string, ids: string[], name: string): Session {
  const picks = orderExercises(ids.map(id => exById(d, id)).filter((e): e is Exercise => !!e));
  const items: SessionItem[] = picks.map((ex, idx) => {
    const pr = prescribe(d, p, st, ex);
    return { slot: idx ? 'extra' : 'primary', exerciseId: ex.id, name: ex.name, ladder: ex.ladder, load: pr.load, eli: pr.eli, sets: pr.sets, reps: pr.reps, dose: ex.dose, amount: pr.amount, reasons: [], anchor: idx === 0 };
  });
  const restA = p.restAccessory ?? d.engine.rest?.accessory ?? 90;
  const restC = p.restCompound ?? d.engine.rest?.compound ?? 120;
  const used = new Set(picks.map(e => e.id));
  const warm = d.exercises.filter(e => e.level <= 1 && !e.ballistic && !used.has(e.id) && isEligible(e, p, st, date, 'normal', [])).slice(0, 2);
  const wmin = 4;
  const wInfo = describeFormat('flow', { mode: 'countup', minutes: wmin }, warm.length, 2);
  const blocks: WorkoutBlock[] = [{
    id: 'warmup', kind: 'warmup', title: 'Warm-up', formatId: 'flow', formatName: wInfo.name, summary: wInfo.summary, howTo: wInfo.howTo,
    clock: { mode: 'countup', minutes: wmin }, rounds: 2,
    exercises: warm.map(e => {
      const light = e.usesBag ? snapToBag(e, startEliMax(p) * 0.35, p, d.factors) : null;
      return { exerciseId: e.id, name: e.name, sets: 1, reps: [e.dose === 'reps' ? 8 : 1], dose: e.dose, amount: e.dose === 'time' ? 20 : e.dose === 'distance' ? 20 : undefined, cue: e.cue, load: light?.fits ? light.load : undefined };
    }),
  }];
  items.forEach((it, idx) => {
    const ex = picks[idx];
    blocks.push(strengthBlock(`main${idx + 1}`, `${'ABCDEFGH'[idx] ?? 'X'} · ${it.anchor ? 'Main lift' : 'Lift'}`, [{
      exerciseId: it.exerciseId, name: it.name, sets: it.sets, reps: it.reps, dose: it.dose, amount: it.amount, load: it.load, cue: ex.cue, itemIdx: idx,
    }], it.anchor ? restC : restA));
  });
  blocks.push({ id: 'cooldown', kind: 'cooldown', title: 'Cool-down', formatId: 'flow', formatName: 'Cool-down', summary: '3 min easy', howTo: ['Walk easy until your breathing settles.', 'Rate what you lifted, then save the workout.'], clock: { mode: 'countup', minutes: 3 }, exercises: [] });
  const draft = { kind: 'full' as const, blocks, date, dayName: name || 'Custom', nameLocked: true, programId: p.programId, blockName: 'Custom', week: 1, deload: false, readiness: 'normal' as const, minutes: p.sessionMinutes || 30, items, why: '', reasons: [] as string[] };
  const fitted = ensureWarmup(d, p, fitToDuration(draft, p.sessionMinutes || draft.minutes));
  fitted.dayName = name || 'Custom';
  fitted.nameLocked = true;
  fitted.why = coachNote(fitted, st);
  return fitted;
}

export function recommendations(d: Data, p: Profile, st: AppState, date: string, current: Exercise, opts: { sameMuscle: boolean; equipment: 'all' | 'bag' | 'body'; easier: boolean; q: string; skip?: string[] }) {
  const q = opts.q.trim().toLowerCase();
  const skip = new Set(opts.skip ?? [current.id]);
  return d.exercises.filter(e => {
    if (skip.has(e.id)) return false;
    if (!isEligible(e, p, st, date, 'normal', [])) return false;
    if (opts.sameMuscle && e.pattern !== current.pattern) return false;
    if (opts.equipment === 'bag' && !e.usesBag) return false;
    if (opts.equipment === 'body' && e.usesBag) return false;
    if (opts.easier && (e.level > current.level || e.ballistic)) return false;
    if (q && !e.name.toLowerCase().includes(q) && !e.pattern.includes(q)) return false;
    return true;
  }).sort((a, b) => Math.abs(a.level - current.level) - Math.abs(b.level - current.level) || a.name.localeCompare(b.name)).slice(0, 40);
}

export function loadChoices(p: Profile, needsHandles: boolean) {
  return ownedEquipment(p, needsHandles).map(l => ({
    key: `${l.bagId}:${l.weight}`,
    name: l.bagName,
    weight: l.weight,
    kind: (l.bagName === 'Kettlebell' ? 'kb' : 'bag') as 'bag' | 'kb',
    load: l,
  }));
}

/** Warm-up load is an owned weight under the working load, or an empty bag. */
export function warmLoad(owned: number[], working: number, index: number) {
  const below = owned.filter(w => w > 0 && w < working).sort((a, b) => a - b);
  return below.length ? below[Math.min(index, below.length - 1)] : 0;
}

export function lighterLoad(p: Profile, needsHandles: boolean, weight: number) {
  const loads = loadChoices(p, needsHandles).map(l => l.load).filter(l => l.weight < weight - 0.01);
  return loads.length ? loads[loads.length - 1] : undefined;
}

export function distParts(meters: number, units: Units) {
  const unitM = units === 'kg' ? 1000 : 1609.344;
  const unit = units === 'kg' ? 'km' : 'mi';
  return { value: meters / unitM, unit, unitM };
}

export function paceText(meters: number, seconds: number, units: Units) {
  const { unit, unitM } = distParts(meters, units);
  if (meters < 20 || seconds < 5) return '—';
  const sec = seconds / (meters / unitM);
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')} /${unit}`;
}

export function formatDist(meters: number, units: Units) {
  const { value, unit } = distParts(meters, units);
  const digits = value >= 10 ? 1 : 2;
  return `${value.toFixed(digits)} ${unit}`;
}

export function haversine(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371000;
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function csvEscape(c: string) { return `"${c.replace(/"/g, '""')}"`; }

export { clockFor };
