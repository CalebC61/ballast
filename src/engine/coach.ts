import { daysBetween, exById } from './core';
import { DATA } from './data';
import type { AppState, Session, SessionItem } from './types';

/** A coach does not write a 50-minute AMRAP. These are the long edges of a hard piece. */
const CAP: Record<string, number> = {
  amrap: 20, emom: 16, e2mom: 16, fortime: 18, chipper: 15, deathby: 12,
  density: 16, ladder: 12, tabata: 16, intervals: 24, complex: 15,
};
const GRIP_HOLDS = new Set(['handles', 'suitcase', 'offset']);
const LEGS = new Set(['squat', 'hinge', 'lunge']);
const PREP = new Set(['squat', 'hinge', 'lunge', 'pull', 'hpress', 'vpress', 'shoulder', 'core']);

export function metconCap(formatId: string) {
  return CAP[formatId] ?? 20;
}

export function taxesGrip(ex: { pattern: string; hold: string } | undefined) {
  return !!ex && ex.pattern === 'pull' && GRIP_HOLDS.has(ex.hold);
}

export function lowerSets(session: { items?: SessionItem[]; blocks?: Session['blocks'] } | undefined) {
  if (!session) return 0;
  let n = 0;
  const items = session.items ?? [];
  if (items.length) {
    for (const it of items) if (LEGS.has(exById(DATA, it.exerciseId)?.pattern ?? '')) n += it.sets || 0;
    return n;
  }
  for (const b of session.blocks ?? []) {
    if (b.kind === 'warmup' || b.kind === 'cooldown') continue;
    for (const ex of b.exercises) if (LEGS.has(exById(DATA, ex.exerciseId)?.pattern ?? '')) n += ex.sets || 0;
  }
  return n;
}

export function lowerHeavy(session: { items?: SessionItem[]; blocks?: Session['blocks'] } | undefined) {
  return lowerSets(session) >= 6;
}

/** One line a coach would say out loud. */
export function coachNote(session: Session, state?: AppState): string {
  const yesterday = state?.log.some(l => l.kind === 'session' && daysBetween(l.date, session.date) === 1 && lowerHeavy(l.session));
  if (session.reasons.includes('LEGS_EASY') || yesterday) return "Lighter legs today after yesterday's squats.";
  if (session.reasons.includes('BEAT_UP')) return 'Easier work today. You are beat up, so the heavy lifts wait.';
  if (session.reasons.includes('FRESH')) return 'You are fresh, so the main work is a notch heavier.';
  if (session.reasons.includes('DELOAD')) return 'Deload week. Same lifts, fewer sets, so next week can be heavy.';
  if (session.reasons.includes('RETURN')) return 'First session back. Volume is down so you can move well.';
  if (session.items.some(i => i.reasons.includes('REP_LADDER'))) return 'Strength day. The main lift picks up a rep from last time.';
  if (session.kind === 'wod' || session.code === 'C' || session.code === 'I') return 'Engine day. The hard piece stays short so the moves stay sharp.';
  if (session.code === 'E' || session.code === 'R') return 'Easy day. Keep it conversational so the hard days can be hard.';
  if (session.blockName === 'Custom') return 'Your picks, in a coach order. Compounds first, then the rest.';
  return 'Strength day. Push and pull stay apart, and the warm-up matches the main work.';
}

export function coachProblems(session: Session): string[] {
  const problems: string[] = [];
  const hard = new Set(['amrap', 'emom', 'e2mom', 'fortime', 'chipper', 'deathby', 'density', 'ladder']);
  for (const b of session.blocks) {
    if (hard.has(b.formatId) && (b.clock?.minutes ?? 0) > metconCap(b.formatId) + 0.2) problems.push('long-metcon');
  }
  const work = session.blocks.filter(b => b.kind === 'main' || b.kind === 'finisher').flatMap(b => b.exercises);
  const counts: Record<string, number> = {};
  for (let i = 0; i < work.length; i++) {
    const ex = exById(DATA, work[i].exerciseId);
    if (!ex) continue;
    counts[ex.pattern] = (counts[ex.pattern] ?? 0) + 1;
    const prev = i > 0 ? exById(DATA, work[i - 1].exerciseId) : undefined;
    if (taxesGrip(prev) && ex.pattern === 'carry') problems.push('grip-carry');
  }
  if (Object.values(counts).some(n => n >= 3)) problems.push('pattern-pile');
  const warm = new Set(session.blocks.filter(b => b.kind === 'warmup').flatMap(b => b.exercises.map(e => exById(DATA, e.exerciseId)?.pattern)));
  const mains = [...new Set(work.map(e => exById(DATA, e.exerciseId)?.pattern).filter((p): p is string => !!p && PREP.has(p)))];
  if (mains.length && !mains.some(p => warm.has(p))) problems.push('cold-start');
  if (!session.why || session.why.length < 12) problems.push('no-note');
  return [...new Set(problems)];
}

/** Longest run of lower-body days. A coach does not program three in a row. */
export function legStreak(flags: boolean[]) {
  let run = 0;
  let max = 0;
  for (const on of flags) {
    run = on ? run + 1 : 0;
    max = Math.max(max, run);
  }
  return max;
}
