import { DATA, addDays, buildSession, weekStart, type AppState, type Data, type Profile, type Session } from './engine';
import { TIMING, fitToDuration } from './timing';

export const CARDIO = ['run', 'jog', 'ruck'] as const;
export const DEFAULT_TYPES = ['strength', 'emom', 'amrap', 'fortime', 'run', 'ruck'];

export const TYPE_CHOICES: { id: string; label: string }[] = [
  { id: 'strength', label: 'Strength sets' },
  { id: 'emom', label: 'EMOM' },
  { id: 'amrap', label: 'AMRAP' },
  { id: 'intervals', label: 'Intervals' },
  { id: 'tabata', label: 'HIIT' },
  { id: 'fortime', label: 'For time' },
  { id: 'chipper', label: 'Chipper' },
  ...['e2mom', 'ladder', 'deathby', 'complex', 'density', 'carrymedley', 'ruckhybrid', 'racesim', 'benchmark', 'partner', 'flow'].map(id => ({ id, label: id === 'e2mom' ? 'E2MOM' : id === 'fortime' ? 'For time' : id[0].toUpperCase() + id.slice(1) })),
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
}

export interface WeekPlan {
  weekStart: string;
  signature: string;
  days: WeekDayPlan[];
}

export function defaultTrainingDays(n: number): number[] {
  const map: Record<number, number[]> = { 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 3, 4], 6: [0, 1, 2, 3, 4, 5], 7: [0, 1, 2, 3, 4, 5, 6] };
  return map[Math.min(7, Math.max(2, n))] ?? [0, 2, 4];
}

export function trainingDaysOf(p: Profile) {
  const picked = (p.trainingDays ?? []).filter(d => d >= 0 && d <= 6);
  return picked.length ? [...new Set(picked)].sort((a, b) => a - b) : defaultTrainingDays(p.daysPerWeek || 4);
}

export function preferredTypesOf(p: Profile) {
  const known = new Set([...DATA.formats.map(f => f.id), ...CARDIO]);
  const picked = (p.preferredTypes ?? []).filter(id => known.has(id));
  return picked.length ? picked : [...DEFAULT_TYPES];
}

export function settingsKey(p: Profile) {
  return `${p.programId}|${p.sessionMinutes}|${trainingDaysOf(p).join(',')}|${preferredTypesOf(p).join(',')}`;
}

export function sessionLoadMinutes(s: Session) {
  return 5 + s.items.reduce((a, i) => a + i.sets * 2, 0) + (s.finisher?.minutes ?? 0);
}

function withPlanned(st: AppState, date: string, session: Session): AppState {
  return { ...st, log: [...st.log, { id: `plan-${date}`, date, kind: 'session', session }] };
}

function daySession(d: Data, p: Profile, st: AppState, date: string, type: string, minutes: number): Session | undefined {
  try {
    if (type === 'strength') return buildSession(d, p, st, { date, readiness: 'normal', minutes, kind: 'full' });
    if ((CARDIO as readonly string[]).includes(type)) return undefined;
    const session = buildSession(d, p, st, { date, readiness: 'normal', minutes, kind: 'wod', formatId: type });
    const name = d.formats.find(f => f.id === type)?.name;
    if (name) session.dayName = name;
    return session;
  } catch {
    return undefined;
  }
}

export function buildWeek(d: Data, p: Profile, state: AppState, anyDate: string): WeekPlan {
  const start = weekStart(anyDate);
  const train = new Set(trainingDaysOf(p));
  const types = preferredTypesOf(p);
  const minutes = Math.min(120, Math.max(15, p.sessionMinutes || TIMING.defaultMinutes));
  let cursor = state;
  let n = 0;
  const days: WeekDayPlan[] = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(start, i);
    if (!train.has(i)) { days.push({ date, weekday: i, rest: true, type: 'rest', minutes: 0 }); continue; }
    const type = types[n % types.length];
    n++;
    const built = daySession(d, p, cursor, date, type, minutes);
    const session = built ? fitToDuration(built, minutes) : undefined;
    if (session) cursor = withPlanned(cursor, date, session);
    days.push({ date, weekday: i, rest: false, type, minutes: session?.minutes ?? minutes, session });
  }
  return { weekStart: start, signature: settingsKey(p), days };
}

export function loggedDates(state: AppState) {
  return new Set(state.log.map(l => l.date));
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

export function typeLabel(id: string) {
  return TYPE_CHOICES.find(t => t.id === id)?.label ?? id;
}
