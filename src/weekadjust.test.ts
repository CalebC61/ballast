import { describe, expect, it } from 'vitest';
import type { Session } from './engine';
import { commitStartedWorkout } from './preview';
import { emptyState, type Today } from './today';
import { applyStartedWorkout, type WeekPlan } from './week';

function item(exerciseId: string, sets: number): Session['items'][number] {
  return { slot: 'primary', exerciseId, name: exerciseId, ladder: exerciseId, sets, reps: Array(sets).fill(8), dose: 'reps', reasons: [] };
}

function session(date: string, exerciseId: string, sets: number, name = 'Day'): Session {
  return {
    kind: 'full', date, dayName: name, programId: 'hybrid', blockName: 'Base', week: 1, deload: false,
    readiness: 'normal', minutes: 40, items: [item(exerciseId, sets)], why: 'Strength day. The main lift comes first today.', reasons: [],
    blocks: [{ id: 'm', kind: 'main', title: 'Main', formatId: 'strength', formatName: 'Straight sets', summary: 'sets', howTo: ['Lift'], clock: { mode: 'rest', minutes: 2 }, exercises: [{ exerciseId, name, sets, reps: Array(sets).fill(8), dose: 'reps', cue: '' }] }],
  };
}

function week(): WeekPlan {
  const days = ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08'];
  return {
    weekStart: '2026-11-02', signature: 'test',
    days: days.map((date, i) => {
      if (i === 1) return { date, weekday: i, rest: false, type: 'strength', minutes: 40, session: session(date, 'front_loaded_squat', 8, 'Legs') };
      if (i === 2) return { date, weekday: i, rest: false, type: 'strength', minutes: 40, session: session(date, 'sandbag_floor_press', 6, 'Press') };
      return { date, weekday: i, rest: i !== 0, type: i === 0 ? 'strength' : 'rest', minutes: i === 0 ? 40 : 0, session: i === 0 ? session(date, 'bent_over_row', 6, 'Pull') : undefined };
    }),
  };
}

describe('starting a built workout adjusts only the days that clash', () => {
  it('moves tomorrow when today is a leg day and tomorrow was legs', () => {
    const plan = week();
    const legs = session('2026-11-02', 'front_loaded_squat', 8, 'Custom legs');
    const next = applyStartedWorkout(plan, legs, '2026-11-02', new Set());
    expect(next.days[0].session?.items[0].exerciseId).toBe('front_loaded_squat');
    expect(next.days[1].session?.items[0].exerciseId).toBe('sandbag_floor_press');
    expect(next.days[1].note).toBe('Week adjusted');
    expect(next.days[2].session?.items[0].exerciseId).toBe('front_loaded_squat');
    expect(next.days[2].note).toBe('Week adjusted');
    expect(next.days[3].type).toBe('rest');
  });

  it('leaves the rest of the week alone when today does not clash', () => {
    const plan = week();
    const upper = session('2026-11-02', 'sandbag_floor_press', 6, 'Press');
    const next = applyStartedWorkout(plan, upper, '2026-11-02', new Set());
    expect(next.days[0].session?.dayName).toBe('Press');
    expect(next.days.slice(1).map(d => d.session?.items[0]?.exerciseId)).toEqual(plan.days.slice(1).map(d => d.session?.items[0]?.exerciseId));
    expect(next.days.some(d => d.note)).toBe(false);
  });

  it('does not overwrite a day that is already finished', () => {
    const plan = week();
    const kept = plan.days[0].session?.items[0].exerciseId;
    const legs = session('2026-11-02', 'front_loaded_squat', 8, 'Custom legs');
    const next = applyStartedWorkout(plan, legs, '2026-11-02', new Set(['2026-11-02']));
    expect(next.days[0].session?.items[0].exerciseId).toBe(kept);
    expect(next.days[0].type).toBe('strength');
    expect(next.days.some(d => d.date !== '2026-11-02' && d.type === 'custom')).toBe(true);
  });

  it('does not move a day that is already logged', () => {
    const plan = week();
    const legs = session('2026-11-02', 'front_loaded_squat', 8, 'Custom legs');
    const next = applyStartedWorkout(plan, legs, '2026-11-02', new Set(['2026-11-03']));
    expect(next.days[1].session?.items[0].exerciseId).toBe('front_loaded_squat');
    expect(next.days[1].note).toBeUndefined();
  });

  it('discard restores the week from the snapshot taken at Start', () => {
    const plan = week();
    const legs = session('2026-11-02', 'front_loaded_squat', 8, 'Custom legs');
    const today = { session: legs, plan: legs, results: {}, extraExclude: [], readiness: 'normal' as const, minutes: 40, origin: 'custom' as const };
    const committed = commitStartedWorkout(plan, today as Today, 10, new Set());
    expect(committed.today.startedAt).toBe(10);
    expect(committed.week?.days[1].note).toBe('Week adjusted');
    expect(committed.today.weekBefore?.days.map(d => d.session?.items[0]?.exerciseId)).toEqual(plan.days.map(d => d.session?.items[0]?.exerciseId));
    const state = emptyState();
    expect(state.log).toEqual([]);
  });
});
