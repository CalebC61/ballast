import { cardioDose } from './crosstalk';
import { DATA, addDays, buildSession, daysBetween, weekStart, type AppState, type Data, type Profile, type Session, type SessionCode } from './engine';
import { legStreak, lowerHeavy, settleSession } from './engine/coach';
import { sessionMuscles } from './plan';
import { scheduledDeload } from './engine/deload';
import { getProgram } from './engine/program';
import { goalOf, hardCap, templateKinds } from './engine/weekplan';
import { selectFormat } from './engine/select';
import { CARDIO, defaultTrainingDays, preferredTypesOf, settingsSignature, trainingDaysOf } from './settings';
import { TIMING } from './timing';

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
    const session = buildSession(d, p, st, { date, readiness: 'normal', minutes, kind: 'wod', formatId: type === 'racesim' ? 'racesim' : type, code: code === 'H' ? 'H' : 'C', seed });
    const name = d.formats.find(f => f.id === type)?.name;
    if (name) session.dayName = name;
    return session;
  } catch {
    return undefined;
  }
}

export function buildWeek(d: Data, p: Profile, state: AppState, anyDate: string): WeekPlan {
  const start = weekStart(anyDate);
  const train = trainingDaysOf(p).slice(0, 6);
  const baseMinutes = Math.min(90, Math.max(20, p.sessionMinutes || TIMING.defaultMinutes));
  const deload = scheduledDeload(p.experience, Math.max(1, Math.floor(daysBetween(p.startDate, start) / 7) + 1));
  const minutes = deload ? Math.max(20, Math.round(baseMinutes * 0.7)) : baseMinutes;
  const prog = getProgram(d, p);
  const kinds = (prog.splits?.[String(train.length)] ?? templateKinds(goalOf(p), train.length)).slice(0, train.length);
  let cond = kinds.filter(k => k === 'C' || k === 'I' || k === 'H').length;
  const cap = hardCap(p.experience, train.length);
  for (let i = kinds.length - 1; i >= 0 && cond > cap; i--) if (kinds[i] === 'H' || kinds[i] === 'I' || kinds[i] === 'C') { kinds[i] = 'E'; cond--; }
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
  return { weekStart: start, signature: settingsKey(p), days };
}

/** A planned day is done when a real session was saved that day. A short or ad-hoc cardio log does not close it. */
export function loggedDates(state: AppState) {
  return new Set(state.log.filter(l => l.kind === 'session' && (l.seconds == null || l.seconds >= 60)).map(l => l.date.slice(0, 10)));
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

/** Fresh exercises for one open day. Logged days and rest days stay put. */
export function regenerateDay(week: WeekPlan, d: Data, p: Profile, state: AppState, date: string): WeekPlan {
  const done = loggedDates(state);
  return {
    ...week,
    days: week.days.map(day => {
      if (day.date !== date || day.rest || done.has(day.date)) return day;
      const minutes = day.minutes || p.sessionMinutes || 50;
      const session = settleSession(seed => daySession(d, p, state, day.date, day.type, minutes, day.session?.code, seed + 1 + day.date.length), state);
      return session ? { ...day, session, minutes: session.minutes } : day;
    }),
  };
}

/** Reshuffle every day that has not been logged. Days and goals stay. Finished days stay. */
export function regenerateWeek(week: WeekPlan, d: Data, p: Profile, state: AppState): WeekPlan {
  return week.days.reduce((next, day) => regenerateDay(next, d, p, state, day.date), week);
}

export function typeLabel(id: string) {
  return TYPE_CHOICES.find(t => t.id === id)?.label ?? id;
}
