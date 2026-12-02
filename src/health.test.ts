import { describe, expect, it } from 'vitest';
import { deleteLoggedWorkout } from './logbook';
import { exerciseFromLog, exerciseWrite, recordsOf, retract, type HealthPlugin } from './health';
import type { AppState, LogEntry, Profile } from './engine';

const profile = { units: 'kg', bodyweight: 80 } as Profile;

function state(log: LogEntry[]): AppState {
  return { patterns: {}, paused: {}, weekSetAdj: 0, log };
}

describe('Health Connect mapping', () => {
  it('maps a strength session to strength training with duration and MET calories', () => {
    const draft = exerciseWrite({
      title: 'Push',
      date: '2026-12-01',
      minutes: 30,
      bodyweight: 80,
      units: 'kg',
      kind: 'strength',
    });
    expect(draft).toMatchObject({ exerciseType: 'strength', title: 'Push', kcal: 240 });
    expect(new Date(draft!.end).getTime() - new Date(draft!.start).getTime()).toBe(30 * 60 * 1000);
    const start = new Date(draft!.start);
    expect(start.getFullYear()).toBe(2026);
    expect(start.getMonth()).toBe(11);
    expect(start.getDate()).toBe(1);
    expect(draft!.distanceM).toBeUndefined();
  });

  it('maps runs, rucks, intervals, and mixed days, and keeps distance only for runs and rucks', () => {
    const run = exerciseWrite({ title: 'Run', date: '2026-12-01', seconds: 1200, distanceM: 5000, bodyweight: 80, units: 'kg', kind: 'run', startedAt: '2026-12-01T15:00:00.000Z' })!;
    expect(run.exerciseType).toBe('running');
    expect(run.distanceM).toBe(5000);
    expect(run.start).toBe('2026-12-01T15:00:00.000Z');
    expect(new Date(run.end).getTime() - new Date(run.start).getTime()).toBe(1200 * 1000);
    expect(run.kcal).toBe(Math.round(9.8 * 80 * (1200 / 3600)));

    const jog = exerciseWrite({ title: 'Jog', date: '2026-12-01', minutes: 30, bodyweight: 80, units: 'kg', kind: 'jog' })!;
    expect(jog.exerciseType).toBe('running');
    expect(jog.kcal).toBe(280);

    const ruck = exerciseWrite({ title: 'Ruck Day', date: '2026-12-01', minutes: 45, distanceM: 3200, bodyweight: 80, units: 'kg', kind: 'ruck' })!;
    expect(ruck.exerciseType).toBe('hiking');
    expect(ruck.distanceM).toBe(3200);
    expect(ruck.kcal).toBe(480);

    expect(exerciseWrite({ title: 'Intervals', date: '2026-12-01', minutes: 10, bodyweight: 80, units: 'kg', kind: 'hiit' })!.exerciseType).toBe('hiit');
    expect(exerciseWrite({ title: 'Hyrox Sim', date: '2026-12-01', minutes: 40, bodyweight: 80, units: 'kg', kind: 'hyrox' })!.exerciseType).toBe('bootcamp');
    expect(exerciseWrite({ title: 'Engine', date: '2026-12-01', minutes: 20, bodyweight: 80, units: 'kg', kind: 'conditioning' })!.exerciseType).toBe('bootcamp');
    expect(exerciseWrite({ title: 'Something else', date: '2026-12-01', minutes: 20, bodyweight: 80, units: 'kg', kind: 'other' })!.exerciseType).toBe('other');

    const logged = exerciseFromLog({
      id: 's', date: '2026-12-01', kind: 'session', title: 'Ruck Day', seconds: 2400, distanceM: 2000,
      session: { code: 'L', dayName: 'Ruck Day', minutes: 40 } as LogEntry['session'],
    }, { bodyweight: 80, units: 'kg' });
    expect(logged).toMatchObject({ exerciseType: 'hiking', title: 'Ruck Day', distanceM: 2000, kcal: Math.round(8 * 80 * (2400 / 3600)) });
  });

  it('skips calories when body weight is missing and skips a session with no duration', () => {
    const light = exerciseWrite({ title: 'Push', date: '2026-12-01', minutes: 30, bodyweight: 0, units: 'lb', kind: 'strength' })!;
    expect(light.kcal).toBeUndefined();
    expect(light.exerciseType).toBe('strength');
    expect(exerciseWrite({ title: 'Push', date: '2026-12-01', seconds: 0, minutes: 0, bodyweight: 80, units: 'kg', kind: 'strength' })).toBeNull();
    const pounds = exerciseWrite({ title: 'Push', date: '2026-12-01', minutes: 30, bodyweight: 185, units: 'lb', kind: 'strength' })!;
    expect(pounds.kcal).toBe(Math.round(6 * (185 / 2.20462) * 0.5));
  });

  it('deletes only the Health Connect records stored on that workout', async () => {
    const kept: LogEntry = { id: 'keep', date: '2026-12-01', kind: 'session', title: 'Legs', health: { sessionId: 'hc-keep' } };
    const gone: LogEntry = {
      id: 'gone', date: '2026-12-02', kind: 'session', title: 'Run', distanceM: 4000,
      health: { sessionId: 'hc-session', distanceId: 'hc-distance', caloriesId: 'hc-kcal' },
    };
    const removed: string[] = [];
    const plugin: HealthPlugin = {
      insert: async () => ({ sessionId: 'unused' }),
      remove: async records => { removed.push(...records.map(record => `${record.kind}:${record.id}`)); },
    };
    const next = deleteLoggedWorkout(profile, state([kept, gone]), 'gone');
    await retract(plugin, gone.health);
    expect(removed).toEqual(['session:hc-session', 'distance:hc-distance', 'calories:hc-kcal']);
    expect(next.log.map(entry => entry.id)).toEqual(['keep']);
    expect(recordsOf(next.log[0].health).map(record => record.id)).toEqual(['hc-keep']);
    await retract(plugin, undefined);
    expect(removed).toHaveLength(3);
  });
});
