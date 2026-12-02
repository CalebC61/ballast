import { describe, expect, it } from 'vitest';
import { DATA, type AppState, type Profile } from './engine';
import { exercisesForGroups, musclesFor, orderExercises } from './muscles';
import { sessionFromPicks } from './plan';
import { TIMING, estimateMinutes } from './timing';

const profile = (): Profile => ({
  units: 'lb', bodyweight: 180, bags: [{ id: 'a', name: 'Bag', weight: 50, handles: true, adjustable: false }],
  kettlebells: [], experience: 2, programId: 'hybrid', startDate: '2026-10-01', daysPerWeek: 4, sessionMinutes: 30,
  excluded: [], painAreas: [], unlockAdvanced: true, trainingDays: [0, 1, 3, 4], preferredTypes: ['strength'],
});
const state = (): AppState => ({ patterns: {}, paused: {}, weekSetAdj: 0, log: [] });

describe('muscle tags and the builder', () => {
  it('gives every exercise at least one muscle group', () => {
    for (const ex of DATA.exercises) expect(musclesFor(ex).length).toBeGreaterThan(0);
    const quads = exercisesForGroups(DATA.exercises, ['quads']).map(e => e.id);
    expect(quads).toContain('front_loaded_squat');
    expect(quads).not.toContain('bent_over_row');
  });
  it('fills sets, load and rest, orders compounds first, and fits the chosen duration', () => {
    const picks = orderExercises([DATA.exercises.find(e => e.id === 'dead_bug_bag_hold')!, DATA.exercises.find(e => e.id === 'front_loaded_squat')!]);
    const ids = ['dead_bug_bag_hold', 'front_loaded_squat', 'sandbag_deadlift'];
    const session = sessionFromPicks(DATA, profile(), state(), '2026-11-02', ids, 'Quads');
    const names = session.items.map(i => i.exerciseId);
    expect(names.indexOf('front_loaded_squat')).toBeLessThan(names.indexOf('dead_bug_bag_hold'));
    for (const item of session.items) {
      expect(item.sets).toBeGreaterThan(0);
      if (DATA.exercises.find(e => e.id === item.exerciseId)?.usesBag) expect(item.load?.weight).toBeGreaterThan(0);
    }
    const main = session.blocks.find(b => b.kind === 'main')!;
    expect(main.restSec).toBeGreaterThan(0);
    const est = estimateMinutes(session);
    expect(est).toBeGreaterThan(30 * (1 - TIMING.tolerance));
    expect(est).toBeLessThan(30 * (1 + TIMING.tolerance));
    expect(picks.length).toBeGreaterThan(0);
  });
});
