import { describe, expect, it } from 'vitest';
import { blockHead, doseParts, fmtElapsed, nextAfterLog, sessionParts, showsSetChips, workLine } from './plan';
import { loggedDates } from './week';
import type { AppState } from './engine';

describe('row prescription', () => {
  it('splits sets from reps, distance, and time', () => {
    expect(doseParts({ sets: 4, reps: [10, 10, 10, 10], dose: 'reps', load: { weight: 50 } })).toEqual({ sets: '4 sets', work: '10 reps', load: '50' });
    expect(doseParts({ sets: 1, reps: [1], dose: 'distance', amount: 400 }).work).toBe('400 m');
    expect(doseParts({ sets: 1, reps: [1], dose: 'reps', amount: '10 reps' })).toEqual({ sets: '', work: '10 reps', load: '' });
    expect(doseParts({ sets: 1, reps: [1, 1], dose: 'distance', amount: '40 m', load: { weight: 50 } }).work).toBe('40 m');
    expect(doseParts({ sets: 3, reps: [1, 1, 1], dose: 'time', amount: 30 }).work).toBe('30 s');
    expect(workLine({ reps: [1, 1], dose: 'distance', amount: 40, load: { weight: 50 } }, [1, 1], 'lb')).toBe('40 m · 50 lb');
    expect(nextAfterLog(1, 0, 0, [3])).toEqual({ nextEi: 0, rest: true, done: false });
    expect(nextAfterLog(2, 0, 0, [2, 2])).toEqual({ nextEi: 1, rest: false, done: false });
    expect(nextAfterLog(2, 1, 0, [2, 2])).toEqual({ nextEi: 0, rest: true, done: false });
    expect(nextAfterLog(2, 1, 1, [2, 2])).toEqual({ nextEi: 1, rest: true, done: true });
    expect(fmtElapsed(2)).toBe('2s');
    expect(fmtElapsed(257)).toBe('4:17');
    const state = { patterns: {}, paused: {}, weekSetAdj: 0, log: [
      { id: 'short', date: '2026-12-01', kind: 'offplan', seconds: 2 },
      { id: 'real', date: '2026-12-02', kind: 'session', seconds: 120 },
    ] } as AppState;
    expect(loggedDates(state).has('2026-12-01')).toBe(false);
    expect(loggedDates(state).has('2026-12-02')).toBe(true);
  });
  it('uses set chips only for straight sets and supersets', () => {
    expect(showsSetChips({ kind: 'main', formatId: 'strength' })).toBe(true);
    expect(showsSetChips({ kind: 'main', formatId: 'superset' })).toBe(true);
    for (const formatId of ['fortime', 'amrap', 'emom', 'tabata', 'intervals', 'chipper', 'run', 'ruck']) {
      expect(showsSetChips({ kind: 'finisher', formatId })).toBe(false);
      expect(showsSetChips({ kind: 'main', formatId })).toBe(false);
    }
    expect(showsSetChips({ kind: 'warmup', formatId: 'strength' })).toBe(false);
  });
  it('names a block once, not on every row', () => {
    expect(blockHead({ kind: 'finisher', formatId: 'fortime', formatName: 'For Time (race order)', exercises: [{}] })).toBe('Finisher');
    expect(blockHead({ kind: 'main', formatId: 'superset', formatName: 'Superset', exercises: [{}, {}] })).toBe('Superset');
  });
  it('groups a session into plain parts with one instruction each', () => {
    const blocks = [
      { id: 'w', kind: 'warmup' as const, title: '', formatId: 'flow', formatName: 'Warm-up', summary: '', howTo: [], clock: { mode: 'countup' as const, minutes: 5 }, exercises: [{ name: 'Squat' }] },
      { id: 'a', kind: 'main' as const, title: '', formatId: 'strength', formatName: 'Straight sets', summary: '', howTo: [], clock: { mode: 'rest' as const, minutes: 2 }, restSec: 120, exercises: [{ name: 'Squat', sets: 4 }] },
      { id: 'b', kind: 'main' as const, title: '', formatId: 'superset', formatName: 'Superset', summary: '', howTo: [], clock: { mode: 'rest' as const, minutes: 1 }, restSec: 60, exercises: [{ name: 'Row', sets: 3 }, { name: 'Press', sets: 3 }] },
      { id: 'f', kind: 'finisher' as const, title: '', formatId: 'amrap', formatName: 'AMRAP', summary: '', howTo: [], clock: { mode: 'amrap' as const, minutes: 12 }, exercises: [{ name: 'Lunge', sets: 1 }] },
    ];
    const parts = sessionParts({ blocks: blocks as never });
    expect(parts.map(p => p.title)).toEqual(['Warm-up', 'Part 1 · Strength', 'Part 2 · Superset', 'Part 3 · Finisher']);
    expect(parts[1].instruction).toContain('rest 2:00');
    expect(parts[2].instruction).toContain('back to back');
    expect(parts[3].instruction).toBe('12 min: as many rounds as you can of the moves below');
    expect(parts[3].hint).toBe('AMRAP');
    expect(parts.some(p => /straight sets/i.test(p.title))).toBe(false);
  });
});
