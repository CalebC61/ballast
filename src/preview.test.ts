import { describe, expect, it } from 'vitest';
import type { Session } from './engine';
import { discardWorkout, previewStrength, startRun, startStrength, tileAction } from './preview';
import { emptyState } from './today';

const session = { dayName: 'Run day', date: '2026-12-01', minutes: 30, kind: 'full', items: [], blocks: [], readiness: 'normal' } as unknown as Session;

describe('Train tiles do not start a workout', () => {
  it('a run, ruck, or intervals tile only opens a preview', () => {
    for (const type of ['run', 'jog', 'ruck', 'intervals', 'hiit']) {
      expect(tileAction(type)).toBe('cardio');
    }
    const draft = previewStrength(session);
    expect(draft.startedAt).toBeUndefined();
    expect(tileAction('strength')).toBe('strength');
    expect(tileAction('rest')).toBe('rest');
  });

  it('Start is what turns a preview into a live session or run', () => {
    const draft = previewStrength(session);
    expect(draft.startedAt).toBeUndefined();
    const live = startStrength(draft, 50);
    expect(live.startedAt).toBe(50);
    const run = startRun('run', 80, { minutes: 30, meters: 5000 });
    expect(run.startedAt).toBe(80);
    expect(run.kind).toBe('run');
    expect(run.aimMin).toBe(30);
  });

  it('discard removes the in-progress workout and writes nothing to history', () => {
    const state = emptyState();
    state.log.push({ id: 'kept', date: '2026-12-01', kind: 'offplan' });
    const after = discardWorkout(state);
    expect(after.today).toBeNull();
    expect(after.run).toBeNull();
    expect(after.state.log).toEqual(state.log);
    expect(after.state.log).toHaveLength(1);
    expect(after.state).toBe(state);
  });
});
