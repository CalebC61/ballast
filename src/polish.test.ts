import { describe, expect, it } from 'vitest';
import { DATA, adapt, buildSession, exById, weeklyAdjust, type AppState, type Profile } from './engine';
import { moveClip } from './move';
import { beforeFinisher, clampSessionDate, doseLine, setExerciseWeight, warmLoad, xpFor } from './plan';
import { buildPreset } from './presets';
import { resumeLive } from './resume';
import { spreadTheseDays } from './settings';
import { loggedDates, planningState } from './week';
import type { Today } from './today';

const state = (): AppState => ({ patterns: {}, paused: {}, weekSetAdj: 0, log: [] });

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

describe('polish', () => {
  it('doseLine uses a string amount instead of inventing reps or metres', () => {
    expect(doseLine({ sets: 1, reps: [1], dose: 'reps', amount: '10 reps', load: { weight: 40 } }, 'lb')).toBe('10 reps · 40 lb');
    expect(doseLine({ sets: 1, reps: [1], dose: 'distance', amount: '25 m', load: { weight: 40 } }, 'lb')).toBe('25 m · 40 lb');
  });

  it('an unrated week does not count as hard', () => {
    const st: AppState = {
      ...state(),
      log: [{ id: '1', date: '2026-11-03', kind: 'session', results: [{ exerciseId: 'x', ladder: 'x', repsDone: [8] }] }],
    };
    expect(weeklyAdjust(st, '2026-11-10').weekSetAdj).toBe(0);
  });

  it('Hard does not add a rep', () => {
    const p = profile();
    const session = buildSession(DATA, p, state(), { date: '2026-10-06', readiness: 'normal', minutes: 45 });
    const item = session.items.find(i => i.dose === 'reps' && i.reps.length)!;
    item.reps = item.reps.map(() => 8);
    for (const block of session.blocks) for (const ex of block.exercises) if (ex.exerciseId === item.exerciseId) ex.reps = [...item.reps];
    const before = item.reps.reduce((a, b) => a + b, 0);
    const next = adapt(DATA, p, state(), session, [{
      exerciseId: item.exerciseId, ladder: item.ladder, repsDone: [...item.reps], rating: 'hard',
    }]);
    const reps = next.patterns[item.ladder].reps ?? [];
    expect(reps.reduce((a, b) => a + b, 0)).toBe(before);
  });

  it('editing one set does not rewrite the move load', () => {
    const session = buildSession(DATA, profile(), state(), { date: '2026-11-02', readiness: 'normal', minutes: 45 });
    const prescribed = session.blocks.find(b => b.kind === 'main')!.exercises[0].load?.weight;
    const next = setExerciseWeight(session, session.blocks.findIndex(b => b.kind === 'main'), 0, prescribed ?? 50, 1);
    const ex = next.blocks.find(b => b.kind === 'main')!.exercises[0];
    expect(ex.load?.weight).toBe(prescribed);
    expect(ex.setWeights?.[1]).toBe(prescribed ?? 50);
  });

  it('a full-body preset never puts more than two moves in a superset', () => {
    const session = buildPreset(DATA, profile(), state(), { id: 'full', date: '2026-11-04', minutes: 45, seed: 3 });
    for (const block of session.blocks) {
      if (block.kind === 'warmup' || block.kind === 'cooldown') continue;
      expect(block.exercises.length, block.title).toBeLessThanOrEqual(2);
    }
  });

  it('an unfinished finisher does not close the planned day', () => {
    const st = {
      ...state(),
      log: [{ id: 'u', date: '2026-12-01', kind: 'session' as const, seconds: 600, finisherScore: 'Unfinished' }],
    };
    expect(loggedDates(st).has('2026-12-01')).toBe(false);
  });

  it('a future workout is saved on today', () => {
    expect(clampSessionDate('2026-12-04', '2026-12-01')).toBe('2026-12-01');
    expect(clampSessionDate('2026-11-30', '2026-12-01')).toBe('2026-11-30');
  });

  it('warm-up loads are owned or empty', () => {
    expect(warmLoad([60], 60, 0)).toBe(0);
    expect(warmLoad([60], 60, 1)).toBe(0);
    expect(warmLoad([40, 60], 60, 0)).toBe(40);
    expect(warmLoad([40, 60], 60, 1)).toBe(40);
  });

  it('a few seconds of cardio is not an experience point', () => {
    expect(xpFor(0, 80, 0)).toBe(0);
  });

  it('planning a week applies last week’s hard sessions', () => {
    const st: AppState = {
      ...state(),
      log: [{ id: '1', date: '2026-11-03', kind: 'session', results: [{ exerciseId: 'x', ladder: 'x', repsDone: [8], rating: 'hard' }] }],
    };
    expect(planningState(DATA, profile(), st, '2026-11-10').weekSetAdj).toBe(-1);
  });

  it('a hinge day finisher does not include a squat', () => {
    const session = buildSession(DATA, profile(), state(), { date: '2026-10-06', readiness: 'normal', minutes: 50, kind: 'full' });
    const fin = session.blocks.find(b => b.kind === 'finisher');
    expect(fin, session.dayName).toBeTruthy();
    const pats = fin!.exercises.map(ex => exById(DATA, ex.exerciseId)?.pattern);
    expect(pats, fin!.exercises.map(e => e.name).join(', ')).not.toContain('squat');
  });

  it('box squat, upright row, and shoulder squat do not use a title-card still', () => {
    for (const id of ['sandbag_box_squat', 'upright_row', 'shoulder_squat']) {
      const clip = moveClip(id);
      expect(clip?.title ?? '', id).not.toMatch(/greatest|what happened|for a year|shoulder exercises|how to perform/i);
    }
  });

  it('reload keeps the open exercise, the next set, and the rest', () => {
    const session = buildSession(DATA, profile(), state(), { date: '2026-10-06', readiness: 'normal', minutes: 45 });
    const main = session.blocks.find(b => b.kind === 'main' && b.exercises[0]?.sets > 1)!;
    const today = {
      session, plan: session, results: {}, extraExclude: [], readiness: 'normal' as const, minutes: 45,
      startedAt: 1_000, place: 'logging' as const, partAt: 0,
      openKey: `${main.id}:0`,
      marks: { [`${main.id}:0:0`]: { reps: 8, weight: 60, logged: true } },
      restUntil: 20_000,
    } satisfies Partial<Today>;
    const live = resumeLive(today as Today, 10_000);
    expect(live.place).toBe('logging');
    expect(live.openKey).toBe(`${main.id}:0`);
    expect(live.setIndex).toBe(1);
    expect(live.restRemainingSec).toBeGreaterThan(0);
    expect(live.partIndex).toBeGreaterThan(0);
  });

  it('a timed finisher is not preceded by a rest', () => {
    expect(beforeFinisher(true)).toBe('ready');
    expect(beforeFinisher(false)).toBe('rest');
  });

  it('spreading days keeps the same count', () => {
    expect(spreadTheseDays(3)).toMatchObject({ daysPerWeek: 3, label: 'Spread these 3 days' });
    expect(spreadTheseDays(3).trainingDays).toHaveLength(3);
  });
});
