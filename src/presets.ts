import { legCutFraction, LEG_PATTERNS } from './crosstalk';
import { buildSession, ensureWarmup, exById, isEligible, type AppState, type Data, type Exercise, type Profile, type Readiness, type Session } from './engine';
import { coachNote, settleSession } from './engine/coach';
import { fitSession } from './engine/time';
import { sessionFromPicks } from './plan';
import { scaledSets } from './readiness';

export const PRESETS = [
  { id: 'full', label: 'Full body', kind: 'full' as const, code: 'S' as const },
  { id: 'conditioning', label: 'Conditioning', kind: 'wod' as const, code: 'C' as const },
] as const;

export type PresetId = (typeof PRESETS)[number]['id'];

const METCON = ['amrap', 'emom', 'fortime'] as const;

const PREFER: Record<string, string[]> = {
  squat: ['front_loaded_squat', 'bear_hug_squat', 'sandbag_box_squat'],
  hinge: ['sandbag_deadlift', 'romanian_deadlift', 'zercher_deadlift'],
  hpress: ['sandbag_floor_press', 'push_up_with_bag_drag'],
  vpress: ['sandbag_shoulder_press', 'push_press', 'thruster'],
  pull: ['bent_over_row', 'seal_row', 'upright_row'],
  carry: ['bear_hug_carry', 'farmer_carry_handles', 'front_loaded_carry'],
  core: ['dead_bug_bag_hold', 'plank_drag', 'side_plank_drag'],
};

function pick(d: Data, p: Profile, st: AppState, date: string, patterns: string[], readiness: Readiness, salt: number, used: Set<string>) {
  const pool = d.exercises.filter(e => patterns.includes(e.pattern) && !used.has(e.id) && e.level <= Math.max(1, p.experience) && isEligible(e, p, st, date, readiness, []));
  const rank = (e: Exercise) => {
    const list = PREFER[e.pattern] ?? [];
    const at = list.indexOf(e.id);
    return at < 0 ? 50 + e.level : at;
  };
  const ordered = [...pool].sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id));
  if (!ordered.length) return undefined;
  const window = ordered.slice(0, 3);
  const chosen = window[Math.abs(salt) % window.length];
  used.add(chosen.id);
  return chosen;
}

/** Keep the first lift alone. Pair the rest, never more than two, and drop anything past three parts. */
function shapeParts(session: Session) {
  const mains = () => session.blocks.filter(b => b.kind === 'main');
  const rest = mains().slice(1);
  for (let i = 0; i < rest.length; i += 2) {
    const block = rest[i];
    const extra = rest[i + 1];
    if (!extra || block.exercises.length >= 2) continue;
    const sets = Math.min(block.exercises[0]?.sets ?? 1, extra.exercises[0]?.sets ?? 1);
    block.exercises.push(...extra.exercises.slice(0, 1));
    for (const ex of block.exercises) {
      ex.sets = sets;
      ex.reps = ex.reps.slice(0, sets);
      while (ex.reps.length < sets) ex.reps.push(ex.reps[ex.reps.length - 1] ?? 8);
    }
    block.formatId = 'superset';
    block.formatName = 'Superset';
    session.blocks = session.blocks.filter(b => b !== extra);
  }
  while (mains().length > 3) {
    const last = mains().at(-1)!;
    session.blocks = session.blocks.filter(b => b !== last);
  }
  for (const block of mains()) {
    if (block.exercises.length > 2) block.exercises = block.exercises.slice(0, 2);
    block.exercises.forEach((ex, n) => { ex.tag = block.exercises.length > 1 ? `A${n + 1}` : undefined; });
  }
}

function matchWarmup(d: Data, session: Session) {
  const warm = session.blocks.find(b => b.kind === 'warmup');
  if (!warm) return;
  const have = new Set(warm.exercises.map(e => exById(d, e.exerciseId)?.pattern));
  for (const it of session.items) {
    const pat = exById(d, it.exerciseId)?.pattern;
    if (!pat || have.has(pat)) continue;
    const easy = d.exercises.find(e => e.pattern === pat && e.level <= 1 && !e.ballistic);
    if (!easy) continue;
    warm.exercises.push({ exerciseId: easy.id, name: easy.name, sets: 1, reps: [8], dose: easy.dose, cue: easy.cue });
    have.add(pat);
  }
}

/** Squat or lunge, a hinge, a push, a pull, and a carry or core. Not a renamed copy of the week's strength day. */
function fullBody(d: Data, p: Profile, st: AppState, date: string, minutes: number, readiness: Readiness, seed: number): Session {
  const used = new Set<string>();
  const push = seed % 2 === 0 ? ['hpress', 'vpress'] : ['vpress', 'hpress'];
  const trunk = seed % 2 === 0 ? ['carry', 'core'] : ['core', 'carry'];
  const slots: string[][] = [['squat', 'lunge'], ['hinge'], push, ['pull']];
  if (minutes >= 35) slots.push(trunk);
  if (minutes >= 45) slots.push(minutes % 2 === 0 ? ['core'] : ['carry']);
  if (minutes >= 55) slots.push(['shoulder', 'core']);
  const chosen: Exercise[] = [];
  slots.forEach((patterns, i) => {
    const ex = pick(d, p, st, date, [patterns[0]], readiness, seed + i, used)
      ?? (patterns[1] ? pick(d, p, st, date, [patterns[1]], readiness, seed + i, used) : undefined);
    if (ex) chosen.push(ex);
  });
  const draft = sessionFromPicks(d, p, st, date, chosen.map(e => e.id), 'Full body');
  draft.minutes = minutes;
  draft.blockName = 'Full body';
  draft.readiness = readiness;
  const cut = legCutFraction(st, date);
  if (cut > 0) {
    for (const it of draft.items) {
      const pat = exById(d, it.exerciseId)?.pattern ?? '';
      if (!LEG_PATTERNS.includes(pat)) continue;
      it.sets = Math.max(1, Math.round(it.sets * (1 - cut)));
      it.reps = it.reps.slice(0, it.sets);
      it.reasons = [...it.reasons, 'LEGS_EASY'];
    }
    draft.reasons = [...draft.reasons, 'LEGS_EASY'];
  }
  if (readiness === 'beat') {
    for (const it of draft.items) {
      it.sets = scaledSets(it.sets, 'beat');
      it.reps = it.reps.slice(0, it.sets);
      it.reasons = [...it.reasons, 'BEAT_UP'];
    }
    draft.reasons = [...draft.reasons, 'BEAT_UP'];
    for (const b of draft.blocks) for (const ex of b.exercises) {
      const item = draft.items.find(i => i.exerciseId === ex.exerciseId);
      if (!item) continue;
      ex.sets = item.sets;
      ex.reps = item.reps.slice(0, item.sets);
    }
  }
  matchWarmup(d, draft);
  shapeParts(draft);
  const fitted = ensureWarmup(d, p, fitSession(draft, minutes));
  fitted.dayName = 'Full body';
  fitted.blockName = 'Full body';
  fitted.why = coachNote(fitted, st);
  return fitted;
}

function conditioning(d: Data, p: Profile, st: AppState, date: string, minutes: number, readiness: Readiness, seed: number): Session {
  const formatId = METCON[Math.abs(seed) % METCON.length];
  const session = buildSession(d, p, st, { date, minutes, readiness, kind: 'wod', code: 'C', formatId, seed, bare: true });
  session.dayName = 'Conditioning';
  session.blockName = 'Conditioning';
  session.why = coachNote(session, st);
  return session;
}

/** A preset is a finished session. The caller opens it. Nothing is logged and the week stays put until Start. */
export function buildPreset(d: Data, p: Profile, st: AppState, o: { id: PresetId; date: string; minutes: number; readiness?: Readiness; seed?: number }): Session {
  const preset = PRESETS.find(x => x.id === o.id) ?? PRESETS[0];
  const readiness = o.readiness ?? 'normal';
  const base = o.seed ?? 1;
  const made = settleSession(seed => {
    const n = base * 10 + seed;
    return preset.id === 'conditioning'
      ? conditioning(d, p, st, o.date, o.minutes, readiness, n)
      : fullBody(d, p, st, o.date, o.minutes, readiness, n);
  }, st);
  if (!made) throw new Error('Could not build that preset');
  made.dayName = preset.label;
  made.nameLocked = true;
  return made;
}
