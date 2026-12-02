import { cardioDose } from './crosstalk';
import { DATA, addDays, applyBlockBoundary, buildSession, daysBetween, exById, hashSeed, isEligible, rng, weekStart, weeklyAdjust, type AppState, type Data, type Exercise, type Profile, type Session, type SessionCode } from './engine';
import { coachNote, coachProblems, legStreak, lowerHeavy, settleSession } from './engine/coach';
import { sessionMuscles } from './plan';
import { scheduledDeload } from './engine/deload';
import { getProgram } from './engine/program';
import { goalOf, hardCap, templateKinds } from './engine/weekplan';
import { selectFormat } from './engine/select';
import { CARDIO, defaultTrainingDays, preferredTypesOf, settingsSignature, trainingDaysOf } from './settings';
import { assignDayNames } from './names';
import { TIMING, reshapeDuration } from './timing';

export { CARDIO, defaultTrainingDays, preferredTypesOf, trainingDaysOf };
export const DEFAULT_TYPES = ['strength', 'emom', 'amrap', 'fortime', 'run', 'ruck'];

export const TYPE_CHOICES: { id: string; label: string }[] = [
  { id: 'strength', label: 'Strength sets' },
  { id: 'emom', label: 'EMOM' },
  { id: 'amrap', label: 'AMRAP' },
  { id: 'intervals', label: 'Intervals' },
  { id: 'tabata', label: 'HIIT' },
  { id: 'fortime', label: 'For time' },
  { id: 'chipper', label: 'Chipper' },
  ...['e2mom', 'ladder', 'deathby', 'complex', 'density', 'carrymedley', 'ruckhybrid', 'racesim', 'benchmark', 'partner', 'flow'].map(id => ({ id, label: ({
    e2mom: 'E2MOM', ladder: 'Ladder', deathby: 'Death by', complex: 'Complex', density: 'Density',
    carrymedley: 'Carry medley', ruckhybrid: 'Ruck hybrid', racesim: 'Race sim', benchmark: 'Benchmark', partner: 'Partner', flow: 'Flow',
  } as Record<string, string>)[id] ?? id })),
  { id: 'run', label: 'Run' },
  { id: 'jog', label: 'Jog' },
  { id: 'ruck', label: 'Ruck' },
];

export interface WeekDayPlan {
  date: string;
  weekday: number;
  rest: boolean;
  type: string;
  minutes: number;
  session?: Session;
  /** Set when a started workout forced this day to move. */
  note?: string;
}

export interface WeekPlan {
  weekStart: string;
  signature: string;
  days: WeekDayPlan[];
}

export function settingsKey(p: Profile) {
  return settingsSignature(p);
}

export function sessionLoadMinutes(s: Session) {
  return 5 + s.items.reduce((a, i) => a + i.sets * 2, 0) + (s.finisher?.minutes ?? 0);
}

function withPlanned(st: AppState, date: string, session: Session): AppState {
  return { ...st, log: [...st.log, { id: `plan-${date}`, date, kind: 'session', session }] };
}

function uiType(id: string) {
  if (id.startsWith('run')) return id.includes('interval') ? 'intervals' : 'run';
  if (id.startsWith('ruck')) return 'ruck';
  if (id.includes('sim')) return 'racesim';
  return DATA.formats.some(f => f.id === id) ? id : 'emom';
}

function dayType(p: Profile, kind: SessionCode, date: string) {
  const level = p.experience;
  const preferred = p.preferredTypes ?? [];
  if (kind === 'S') return 'strength';
  if (kind === 'R') return 'jog';
  const pick = selectFormat({ slot: kind, level, preferred, variety: p.variety ?? 'strict', goal: goalOf(p), seed: `${date}:${kind}` });
  return uiType(pick.id);
}

function daySession(d: Data, p: Profile, st: AppState, date: string, type: string, minutes: number, code: SessionCode | undefined, seed: number): Session | undefined {
  try {
    if (type === 'strength' || code === 'S') return buildSession(d, p, st, { date, readiness: 'normal', minutes, kind: 'full', code: 'S', seed });
    if ((CARDIO as readonly string[]).includes(type) || code === 'E' || code === 'L' || code === 'I' || code === 'R') return undefined;
    return buildSession(d, p, st, { date, readiness: 'normal', minutes, kind: 'wod', formatId: type === 'racesim' ? 'racesim' : type, code: code === 'H' ? 'H' : 'C', seed });
  } catch {
    return undefined;
  }
}

/** The state a new week is built from: last week's effort, then a block boundary. */
export function planningState(d: Data, p: Profile, state: AppState, anyDate: string) {
  return weeklyAdjust(applyBlockBoundary(d, p, state, anyDate), anyDate);
}

export function buildWeek(d: Data, p: Profile, state: AppState, anyDate: string): WeekPlan {
  const planned = planningState(d, p, state, anyDate);
  state = planned;
  const start = weekStart(anyDate);
  const train = trainingDaysOf(p).slice(0, 6);
  const baseMinutes = Math.min(90, Math.max(20, p.sessionMinutes || TIMING.defaultMinutes));
  const deload = scheduledDeload(p.experience, Math.max(1, Math.floor(daysBetween(p.startDate, start) / 7) + 1));
  const minutes = deload ? Math.max(20, Math.round(baseMinutes * 0.7)) : baseMinutes;
  const prog = getProgram(d, p);
  const explicit = prog.splits?.[String(train.length)];
  const kinds = (explicit ?? templateKinds(goalOf(p), train.length)).slice(0, train.length);
  if (!explicit) {
    let cond = kinds.filter(k => k === 'C' || k === 'I' || k === 'H').length;
    const cap = hardCap(p.experience, train.length);
    for (let i = kinds.length - 1; i >= 0 && cond > cap; i--) if (kinds[i] === 'H' || kinds[i] === 'I' || kinds[i] === 'C') { kinds[i] = 'E'; cond--; }
  }
  const byDay = new Map(train.map((weekday, i) => [weekday, kinds[i] ?? 'S']));
  let cursor = state;
  const days: WeekDayPlan[] = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(start, i);
    const kind = byDay.get(i);
    if (!kind) { days.push({ date, weekday: i, rest: true, type: 'rest', minutes: 0 }); continue; }
    const type = dayType(p, kind, date);
    const cardio = kind === 'E' || kind === 'L' || kind === 'I' || kind === 'R' || (CARDIO as readonly string[]).includes(type);
    const dose = cardio ? cardioDose(cursor, date, type === 'ruck' || kind === 'L' ? 'ruck' : 'run', minutes, p.bags.find(b => b.weight > 0)?.weight ?? 0) : null;
    const session = settleSession(seed => daySession(d, p, cursor, date, type, dose?.minutes ?? minutes, kind, seed), cursor);
    if (session && deload) session.deload = true;
    if (session) cursor = withPlanned(cursor, date, session);
    days.push({ date, weekday: i, rest: false, type, minutes: session?.minutes ?? dose?.minutes ?? minutes, session });
  }
  assignDayNames(days, p.programId, 0);
  return { weekStart: start, signature: settingsKey(p), days };
}

/** A planned day is done when a real session was saved that day. A short or ad-hoc cardio log does not close it. */
export function loggedDates(state: AppState) {
  return new Set(state.log.filter(l => l.kind === 'session' && l.finisherScore !== 'Unfinished' && (l.seconds == null || l.seconds >= 60)).map(l => l.date.slice(0, 10)));
}

/** New settings rebuild open days. Days that already have a log stay as they were. */
export function regenerateRemaining(prev: WeekPlan, d: Data, p: Profile, state: AppState, anyDate: string): WeekPlan {
  const fresh = buildWeek(d, p, state, anyDate);
  const done = loggedDates(state);
  return {
    ...fresh,
    days: fresh.days.map(day => {
      if (!done.has(day.date)) return day;
      return prev.days.find(old => old.date === day.date) ?? day;
    }),
  };
}

function dominant(session: Session | undefined) {
  if (!session) return '';
  const top = sessionMuscles(session)[0];
  return top && top.pct >= 28 ? top.name : '';
}

function clashes(a: Session | undefined, b: Session | undefined) {
  if (!a || !b) return false;
  if (lowerHeavy(a) && lowerHeavy(b)) return true;
  const da = dominant(a);
  const db = dominant(b);
  return !!da && da === db && da !== 'Engine' && da !== 'Core';
}

function trainingBefore(days: WeekDayPlan[], index: number) {
  for (let i = index - 1; i >= 0; i--) if (!days[i].rest && days[i].session) return days[i];
  return undefined;
}

/** Put the started workout on its day, then move only the later days that would pile the same work. Logged days stay put. */
export function applyStartedWorkout(week: WeekPlan, session: Session, date: string, logged: Set<string>): WeekPlan {
  const days = week.days.map(d => ({ ...d }));
  let i = days.findIndex(d => d.date === date);
  if (i < 0) return week;
  if (logged.has(date)) {
    const open = days.findIndex((d, idx) => idx > i && !logged.has(d.date));
    if (open < 0) return week;
    i = open;
  }
  days[i] = { ...days[i], rest: false, type: 'custom', minutes: session.minutes, session, note: days[i].date === date ? undefined : 'Week adjusted' };
  const flags = () => days.map(d => !d.rest && lowerHeavy(d.session));
  for (let j = i + 1; j < days.length; j++) {
    if (logged.has(days[j].date) || days[j].rest || !days[j].session) continue;
    const prev = trainingBefore(days, j);
    const near = !!prev && daysBetween(prev.date, days[j].date) <= 2 && clashes(prev.session, days[j].session);
    const streak = legStreak(flags().slice(0, j + 1)) >= 3 && lowerHeavy(days[j].session);
    if (!near && !streak) continue;
    let swap = -1;
    for (let k = j + 1; k < days.length; k++) {
      if (logged.has(days[k].date) || days[k].rest || !days[k].session) continue;
      if (clashes(days[i].session, days[k].session)) continue;
      const trial = days.map(d => ({ ...d }));
      const moved = trial[j];
      const into = trial[k];
      trial[j] = { ...into, date: moved.date };
      trial[k] = { ...moved, date: into.date };
      if (legStreak(trial.map(d => !d.rest && lowerHeavy(d.session))) >= 3) continue;
      const after = days[k + 1];
      if (after && !after.rest && after.session && daysBetween(days[k].date, after.date) <= 2 && clashes(days[j].session, after.session)) continue;
      swap = k;
      break;
    }
    if (swap < 0) continue;
    const a = days[j];
    const b = days[swap];
    days[j] = { ...b, date: a.date, weekday: a.weekday, note: 'Week adjusted' };
    days[swap] = { ...a, date: b.date, weekday: b.weekday, note: 'Week adjusted' };
  }
  return { ...week, days };
}

export function exerciseKey(session?: Session) {
  if (!session) return '';
  const formats = session.blocks.filter(b => b.kind === 'finisher' || b.kind === 'main').map(b => b.formatId).join(',');
  return `${session.items.map(i => i.exerciseId).join('|')}#${formats}`;
}

/** True when two lower-body days sit on each other, or three lower days run together. */
export function legWarning(days: WeekDayPlan[]) {
  const flags = days.map(d => !d.rest && lowerHeavy(d.session));
  if (legStreak(flags) >= 3) return 'Three leg days in a row.';
  for (let i = 0; i < days.length; i++) {
    if (days[i].rest || !lowerHeavy(days[i].session)) continue;
    for (let j = i + 1; j < days.length; j++) {
      if (days[j].rest) continue;
      if (daysBetween(days[i].date, days[j].date) <= 1 && lowerHeavy(days[j].session)) return 'Back-to-back leg days.';
      break;
    }
  }
  return null;
}

function replaceExercise(session: Session, fromId: string, next: Exercise): Session {
  const s = structuredClone(session);
  for (const it of s.items) if (it.exerciseId === fromId) { it.exerciseId = next.id; it.name = next.name; it.ladder = next.ladder; }
  for (const b of s.blocks) for (const ex of b.exercises) if (ex.exerciseId === fromId) { ex.exerciseId = next.id; ex.name = next.name; ex.cue = next.cue; }
  if (s.finisher) for (const it of s.finisher.items) if (it.exerciseId === fromId) { it.exerciseId = next.id; it.name = next.name; }
  return s;
}

const WOD_FORMATS = ['emom', 'amrap', 'fortime', 'intervals', 'tabata'];

function variedSession(d: Data, p: Profile, st: AppState, day: WeekDayPlan, seed: number): Session | undefined {
  const minutes = day.minutes || p.sessionMinutes || 50;
  const code = day.session?.code;
  try {
    if (day.type === 'strength' || code === 'S') return buildSession(d, p, st, { date: day.date, readiness: 'normal', minutes, kind: 'full', code: 'S', seed, vary: true });
    if ((CARDIO as readonly string[]).includes(day.type) || code === 'E' || code === 'L' || code === 'I' || code === 'R') return undefined;
    const current = day.session?.blocks.find(b => b.kind === 'finisher')?.formatId ?? day.type;
    const pool = WOD_FORMATS.filter(f => f !== current);
    const formatId = pool[Math.abs(seed) % pool.length] ?? 'emom';
    return buildSession(d, p, st, { date: day.date, readiness: 'normal', minutes, kind: 'wod', formatId, code: code === 'H' ? 'H' : 'C', seed, vary: true });
  } catch {
    return undefined;
  }
}

/** Same muscles, different exercises. Other days stay put. Finished days stay put. */
export function regenerateDay(week: WeekPlan, d: Data, p: Profile, state: AppState, date: string, nonce = Date.now()): WeekPlan {
  const done = loggedDates(state);
  const days = week.days.map((day, index) => {
    const current = day.session;
    if (day.date !== date || day.rest || done.has(day.date) || !current?.items.length) return day;
    const before = exerciseKey(current);
    const beforeProblems = coachProblems(current).length;
    let fallback: Session | undefined;
    for (let n = 1; n <= 16; n++) {
      const roll = rng(hashSeed(`refresh|${date}|${nonce}|${n}`));
      let session = structuredClone(current);
      const used = new Set(session.items.map(i => i.exerciseId));
      const items = [...session.items];
      const start = n % Math.max(1, items.length);
      for (let k = 0; k < items.length; k++) {
        const it = items[(start + k) % items.length];
        const pat = exById(d, it.exerciseId)?.pattern;
        if (!pat) continue;
        const pool = d.exercises.filter(e => e.pattern === pat && e.id !== it.exerciseId && !used.has(e.id) && isEligible(e, p, state, date, current.readiness, []));
        if (!pool.length) continue;
        const pick = pool[Math.floor(roll() * pool.length)];
        used.delete(it.exerciseId);
        used.add(pick.id);
        session = replaceExercise(session, it.exerciseId, pick);
        if (n > 8) break;
      }
      if (exerciseKey(session) === before) continue;
      const trial = week.days.map((x, k) => k === index ? { ...x, session } : x);
      if (legWarning(trial)) continue;
      if (!fallback) fallback = session;
      if (coachProblems(session).length > beforeProblems) continue;
      session.why = coachNote(session, state);
      return { ...day, session };
    }
    return fallback ? { ...day, session: fallback } : day;
  });
  assignDayNames(days, p.programId, nonce, date, done, true);
  return { ...week, days };
}

/** Fresh exercises and formats on every open day. The days and their goals stay. Finished days stay. */
export function regenerateWeek(week: WeekPlan, d: Data, p: Profile, state: AppState, nonce = Date.now()): WeekPlan {
  const done = loggedDates(state);
  let cursor = state;
  const days = week.days.map(day => ({ ...day }));
  for (const day of days) if (day.session && (day.rest || done.has(day.date))) cursor = withPlanned(cursor, day.date, day.session);
  for (let i = 0; i < days.length; i++) {
    const day = days[i];
    if (day.rest || done.has(day.date)) continue;
    const previous = exerciseKey(day.session);
    let best: Session | undefined;
    let bestN = 99;
    for (let n = 1; n <= 8; n++) {
      const session = variedSession(d, p, cursor, day, Math.abs(nonce) + n * 17 + i * 5);
      if (!session) break;
      if (exerciseKey(session) === previous && n < 8) continue;
      const trial = days.map((x, k) => k === i ? { ...x, session } : x);
      if (legWarning(trial)) continue;
      const problems = coachProblems(session).length;
      if (problems < bestN) { best = session; bestN = problems; }
      if (problems === 0) break;
    }
    if (!best) continue;
    if (day.session?.nameLocked) {
      best.dayName = day.session.dayName;
      best.nameLocked = true;
    } else if (day.session) best.dayName = day.session.dayName;
    days[i] = { ...day, session: best, minutes: best.minutes };
    cursor = withPlanned(cursor, day.date, best);
  }
  assignDayNames(days, p.programId, nonce, undefined, done, true);
  return { ...week, days };
}

/** Swap an open day's workout with the next open day in that direction. Finished days stay locked. */
export function moveOpenDay(week: WeekPlan, date: string, dir: -1 | 1, logged: Set<string>): { week: WeekPlan; warning: string | null } {
  const open = week.days.filter(d => !d.rest && !logged.has(d.date));
  const at = open.findIndex(d => d.date === date);
  const next = open[at + dir];
  if (at < 0 || !next) return { week, warning: legWarning(week.days) };
  const days = week.days.map(d => ({ ...d }));
  const a = days.findIndex(d => d.date === date);
  const b = days.findIndex(d => d.date === next.date);
  const left = days[a];
  const right = days[b];
  days[a] = { ...left, type: right.type, minutes: right.minutes, session: right.session ? { ...structuredClone(right.session), date: left.date } : undefined, note: right.note };
  days[b] = { ...right, type: left.type, minutes: left.minutes, session: left.session ? { ...structuredClone(left.session), date: right.date } : undefined, note: left.note };
  const moved = { ...week, days };
  return { week: moved, warning: legWarning(days) };
}

/** This day becomes the following workout. Later open days are planned again. */
export function skipDay(week: WeekPlan, d: Data, p: Profile, state: AppState, date: string, nonce = Date.now()): WeekPlan {
  const done = loggedDates(state);
  const open = week.days.map((day, i) => ({ day, i })).filter(x => x.day.date >= date && !x.day.rest && !done.has(x.day.date));
  if (open.length < 2) return regenerateWeek(week, d, p, state, nonce);
  const days = week.days.map(day => ({ ...day }));
  const following = open[1].day;
  const here = open[0].i;
  days[here] = {
    ...days[here],
    type: following.type,
    minutes: following.minutes,
    session: following.session ? { ...structuredClone(following.session), date: days[here].date } : undefined,
  };
  let cursor = state;
  for (const day of days) if (day.session && (day.date < date || done.has(day.date))) cursor = withPlanned(cursor, day.date, day.session);
  if (days[here].session) cursor = withPlanned(cursor, days[here].date, days[here].session);
  for (let k = 2; k < open.length; k++) {
    const slot = open[k].i;
    const session = variedSession(d, p, cursor, days[slot], Math.abs(nonce) + k * 19);
    if (!session) continue;
    days[slot] = { ...days[slot], session, minutes: session.minutes };
    cursor = withPlanned(cursor, days[slot].date, session);
  }
  return { ...week, days };
}

/** Rebuild one day's volume for a new target length. */
export function resizeDay(week: WeekPlan, date: string, minutes: number, logged: Set<string>): WeekPlan {
  return {
    ...week,
    days: week.days.map(day => {
      if (day.date !== date || day.rest || logged.has(day.date)) return day;
      if (!day.session) return { ...day, minutes };
      const session = reshapeDuration(day.session, minutes);
      return { ...day, session, minutes: session.minutes };
    }),
  };
}

export function workoutShareText(day: WeekDayPlan) {
  const title = day.session?.dayName ?? typeLabel(day.type);
  const lines = [`${title} · ${day.date}`, `${day.minutes} min`];
  for (const it of day.session?.items ?? []) lines.push(`${it.name} · ${it.sets} × ${it.reps[0] ?? ''}`);
  if (!day.session?.items.length) lines.push(typeLabel(day.type));
  return lines.join('\n');
}

export function typeLabel(id: string) {
  return TYPE_CHOICES.find(t => t.id === id)?.label ?? id;
}
