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

function leadNames(session: Session) {
  const names = session.items.map(i => i.name).filter(Boolean).slice(0, 2);
  if (names.length) return names.join(' and ');
  const fin = session.blocks.find(b => b.kind === 'finisher');
  if (fin) return `${fin.formatName} ${Math.round(fin.clock?.minutes || 0)} min`;
  return session.dayName || 'Today';
}

/** One line a coach would say out loud. It names this workout, not a stock sentence. */
export function coachNote(session: Session, state?: AppState): string {
  const lead = leadNames(session);
  const yesterday = state?.log.some(l => l.kind === 'session' && !String(l.id).startsWith('plan-') && daysBetween(l.date, session.date) === 1 && lowerHeavy(l.session));
  if (session.reasons.includes('LEGS_EASY') || yesterday) return `${lead}: lighter legs after yesterday's squats.`;
  if (session.reasons.includes('BEAT_UP')) return `${lead}: easier today because you are beat up.`;
  if (session.reasons.includes('FRESH')) return `${lead}: you are fresh, so this can be a notch heavier.`;
  if (session.reasons.includes('DELOAD')) return `${lead}: deload week, same lifts and fewer sets.`;
  if (session.reasons.includes('RETURN')) return `${lead}: first one back, so the volume is down.`;
  if (session.items.some(i => i.reasons.includes('REP_LADDER'))) return `${lead}: the main lift picks up a rep from last time.`;
  const fin = session.blocks.find(b => b.kind === 'finisher');
  if (session.kind === 'wod' || session.code === 'C' || session.code === 'I') {
    const mins = Math.round(fin?.clock?.minutes || session.minutes);
    return fin ? `${lead}. ${fin.formatName} stays at ${mins} min so the reps stay sharp.` : `${lead}. The hard piece stays short.`;
  }
  if (session.code === 'E' || session.code === 'R') return `${lead}: easy pace, so the next hard day is fresh.`;
  if (session.blockName === 'Custom' || session.blockName === 'Full body') return `${lead}. Compounds first, then the accessories.`;
  return `${lead}. The warm-up matches that work, and push stays away from pull.`;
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
  const warmBlock = session.blocks.find(b => b.kind === 'warmup');
  if (!warmBlock?.exercises.length) problems.push('no-warmup');
  const cap = session.minutes < 35 ? 4 : session.minutes < 50 ? 6 : 7;
  if (work.length > cap) problems.push('too-many-moves');
  let parts = 0;
  let prev = '';
  for (const b of session.blocks) {
    if (b.kind !== 'main' && b.kind !== 'finisher') continue;
    const key = b.kind === 'finisher' ? `fin-${b.id}` : (b.formatId === 'superset' || b.exercises.length > 1 ? 'ss' : 'str');
    if (key !== prev) parts++;
    prev = key;
  }
  if (parts > 3) problems.push('too-many-parts');
  return [...new Set(problems)];
}

function workSlots(session: Session) {
  const slots: { block: Session['blocks'][number]; ei: number }[] = [];
  for (const block of session.blocks) {
    if (block.kind !== 'main' && block.kind !== 'finisher') continue;
    block.exercises.forEach((_, ei) => slots.push({ block, ei }));
  }
  return slots;
}

function swapSlots(a: { block: Session['blocks'][number]; ei: number }, b: { block: Session['blocks'][number]; ei: number }) {
  const left = a.block.exercises[a.ei];
  a.block.exercises[a.ei] = b.block.exercises[b.ei];
  b.block.exercises[b.ei] = left;
}

/** Pull a generated session back inside the coach rules. */
export function repairSession(session: Session, state?: AppState): Session {
  const s = structuredClone(session);
  const hard = new Set(['amrap', 'emom', 'e2mom', 'fortime', 'chipper', 'deathby', 'density', 'ladder']);
  for (const b of s.blocks) {
    if (!hard.has(b.formatId) || b.clock.minutes <= metconCap(b.formatId)) continue;
    b.clock = { ...b.clock, minutes: metconCap(b.formatId) };
    if (s.finisher && b.kind === 'finisher') s.finisher.minutes = b.clock.minutes;
  }
  const slots = workSlots(s);
  const seen: Record<string, number> = {};
  for (const slot of slots) {
    const pat = exById(DATA, slot.block.exercises[slot.ei]?.exerciseId)?.pattern ?? '';
    seen[pat] = (seen[pat] ?? 0) + 1;
    if (seen[pat] < 3) continue;
    const later = slots.find(other => other !== slot && (exById(DATA, other.block.exercises[other.ei]?.exerciseId)?.pattern ?? '') !== pat);
    if (later) swapSlots(slot, later);
    else slot.block.exercises.splice(slot.ei, 1);
  }
  const again = workSlots(s);
  for (let i = 1; i < again.length; i++) {
    const prev = exById(DATA, again[i - 1].block.exercises[again[i - 1].ei]?.exerciseId);
    const cur = exById(DATA, again[i].block.exercises[again[i].ei]?.exerciseId);
    if (!taxesGrip(prev) || cur?.pattern !== 'carry') continue;
    const later = again.findIndex((slot, k) => k > i && exById(DATA, slot.block.exercises[slot.ei]?.exerciseId)?.pattern !== 'carry');
    if (later > i) swapSlots(again[i], again[later]);
    else swapSlots(again[i - 1], again[i]);
  }
  const problems = coachProblems({ ...s, why: s.why || 'placeholder note for the check' });
  if (problems.includes('too-many-moves') || problems.includes('too-many-parts')) {
    const fin = s.blocks.find(b => b.kind === 'finisher');
    if (fin && fin.exercises.length > 2) fin.exercises.pop();
    else if (fin) s.blocks = s.blocks.filter(b => b.kind !== 'finisher');
  }
  if (problems.includes('cold-start') || problems.includes('no-warmup')) {
    const warm = s.blocks.find(b => b.kind === 'warmup');
    const pat = workSlots(s).map(slot => exById(DATA, slot.block.exercises[slot.ei]?.exerciseId)?.pattern).find(p => p && PREP.has(p));
    const easy = pat ? DATA.exercises.find(e => e.pattern === pat && e.level <= 1 && !e.ballistic) : undefined;
    if (warm && easy) warm.exercises.unshift({ exerciseId: easy.id, name: easy.name, sets: 1, reps: [8], dose: easy.dose, cue: easy.cue });
  }
  s.why = coachNote(s, state);
  return s;
}

/** Try a few seeds, then repair, so a generated day is not handed out with a coach problem. */
export function settleSession(make: (seed: number) => Session | undefined, state?: AppState): Session | undefined {
  let last: Session | undefined;
  for (let seed = 0; seed < 8; seed++) {
    const made = make(seed);
    if (!made) return undefined;
    last = made;
    if (coachProblems(made).length === 0) return made;
  }
  let fixed = last!;
  for (let i = 0; i < 4; i++) {
    fixed = repairSession(fixed, state);
    if (coachProblems(fixed).length === 0) return fixed;
  }
  return fixed;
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
