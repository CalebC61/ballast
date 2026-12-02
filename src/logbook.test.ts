import { describe, expect, it } from 'vitest';
import { DATA, adapt, addDays, applyBlockBoundary, buildSession, weeklyAdjust, type AppState, type LogEntry, type Profile, type Session } from './engine';
import { deleteLoggedWorkout, dayTile, recordLoggedWorkout, UNDO_MS } from './logbook';
import { parseBackup } from './backup';
import { historyFor, setsByMuscle, streakWeeks, totalXp } from './plan';
import { buildWeek, loggedDates, planningState } from './week';

const blank = (): AppState => ({ patterns: {}, paused: {}, weekSetAdj: 0, log: [], workouts: [{ id: 'fav', name: 'Keeper', exerciseIds: ['x'], created: '2026-11-01' }], weightLog: [{ date: '2026-11-01', weight: 180 }] });

function profile(): Profile {
  return {
    units: 'lb', bodyweight: 180,
    bags: [{ id: 'a', name: 'Sandbag', weight: 60, handles: true, adjustable: false }],
    kettlebells: [], experience: 2, programId: 'foundation', startDate: '2026-10-01',
    daysPerWeek: 3, sessionMinutes: 45, trainingDays: [0, 2, 4],
    excluded: [], painAreas: [], unlockAdvanced: true, goal: 'general', variety: 'strict',
    preferredTypes: ['strength', 'emom'],
  };
}

function logged(session: Session, id: string, date: string, weight: number): LogEntry {
  const copy = JSON.parse(JSON.stringify(session)) as Session;
  copy.date = date;
  for (const item of copy.items) if (item.load) item.load = { ...item.load, weight };
  for (const block of copy.blocks) for (const ex of block.exercises) if (ex.load) ex.load = { ...ex.load, weight };
  const results = copy.items.map(item => ({ exerciseId: item.exerciseId, ladder: item.ladder, repsDone: item.reps.length ? item.reps : [8], rating: 'hard' as const }));
  return { id, date, kind: 'session', session: copy, results, xp: 40, seconds: 600, title: copy.dayName };
}

function saved(st: AppState, entry: LogEntry) {
  const adapted = weeklyAdjust(applyBlockBoundary(DATA, profile(), adapt(DATA, profile(), st, entry.session!, entry.results!), entry.date), entry.date);
  return { ...adapted, log: [...adapted.log, entry] };
}

describe('delete a logged workout', () => {
  const p = profile();
  const session = buildSession(DATA, p, blank(), { date: '2026-11-30', readiness: 'normal', minutes: 45 });
  const loaded = session.items.find(item => item.load);
  if (!loaded) throw new Error('fixture needs a loaded move');
  const today = '2026-11-30';
  const past = addDays(today, -7);
  const earlier = logged(session, 'earlier', past, 40);
  const latest = logged(session, 'latest', today, 60);
  const before = saved(saved(blank(), earlier), latest);
  const ladder = loaded.ladder;

  it('recomputes the week count, streak, muscle sets, and last-used weight', () => {
    const week = buildWeek(DATA, p, before, today);
    const count = (st: AppState) => week.days.filter(day => !day.rest && loggedDates(st).has(day.date)).length;
    expect(count(before)).toBeGreaterThan(0);
    expect(streakWeeks(before, today)).toBeGreaterThan(1);
    expect(setsByMuscle(before, today).some(m => m.sets > 0)).toBe(true);
    expect(historyFor(before, loaded.exerciseId)[0]?.weight).toBe(60);
    expect(before.patterns[ladder].weight).toBe(60);
    expect(planningState(DATA, p, before, addDays(today, 7)).weekSetAdj).toBe(-1);

    const after = deleteLoggedWorkout(p, before, 'latest');

    expect(after.log.map(l => l.id)).toEqual(['earlier']);
    expect(count(after)).toBe(0);
    expect(streakWeeks(after, today)).toBe(0);
    expect(setsByMuscle(after, today).every(m => m.sets === 0)).toBe(true);
    expect(historyFor(after, loaded.exerciseId).map(row => row.weight)).toEqual([40]);
    expect(after.patterns[ladder].weight).toBe(40);
    expect(planningState(DATA, p, after, addDays(today, 7)).weekSetAdj).toBe(0);
    expect(planningState(DATA, p, after, today).weekSetAdj).toBe(-1);
    expect(totalXp(after)).toBe(40);
    expect(after.workouts).toEqual(before.workouts);
    expect(after.weightLog).toEqual(before.weightLog);
    expect(parseBackup({ version: 1, exportedAt: '2026-12-01T00:00:00.000Z', profile: p, state: after })?.state.log.map(l => l.id)).toEqual(['earlier']);
  });

  it('puts the day tile back to Start today and Missed on a past day', () => {
    expect(dayTile(today, today, loggedDates(before).has(today))).toBe('done');
    const after = deleteLoggedWorkout(p, before, 'latest');
    expect(dayTile(today, today, loggedDates(after).has(today))).toBe('start');
    expect(dayTile(past, today, loggedDates(after).has(past))).toBe('done');
    expect(dayTile(addDays(today, -1), today, loggedDates(after).has(addDays(today, -1)))).toBe('missed');
    expect(dayTile(addDays(today, 2), today, false)).toBe('start');
    const plan = buildWeek(DATA, p, after, today);
    expect(plan.days.find(day => day.date === today)?.rest).toBe(false);
    expect(plan.days.find(day => day.date === past)?.session ?? plan.days.find(day => day.date === today)?.session).toBeTruthy();
    const pastGone = deleteLoggedWorkout(p, before, 'earlier');
    expect(pastGone.log.map(l => l.id)).toEqual(['latest']);
    expect(dayTile(past, today, loggedDates(pastGone).has(past))).toBe('missed');
    expect(dayTile(today, today, loggedDates(pastGone).has(today))).toBe('done');
  });

  it('undo puts that session, and only that session, back', () => {
    expect(UNDO_MS).toBe(5000);
    const after = deleteLoggedWorkout(p, before, 'latest');
    const undone = recordLoggedWorkout(p, after, latest);
    expect(undone.log.map(l => l.id)).toEqual(['earlier', 'latest']);
    expect(streakWeeks(undone, today)).toBe(streakWeeks(before, today));
    expect(setsByMuscle(undone, today)).toEqual(setsByMuscle(before, today));
    expect(historyFor(undone, loaded.exerciseId)[0]?.weight).toBe(60);
    expect(undone.patterns[ladder].weight).toBe(before.patterns[ladder].weight);
    expect(planningState(DATA, p, undone, addDays(today, 7)).weekSetAdj).toBe(-1);
    expect(loggedDates(undone).has(today)).toBe(true);
    expect(undone.workouts).toEqual(before.workouts);
  });
});
