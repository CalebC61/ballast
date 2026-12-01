import { describe, expect, it } from 'vitest';
import { blockHead, doseParts, showsSetChips } from './plan';

describe('row prescription', () => {
  it('splits sets from reps, distance, and time', () => {
    expect(doseParts({ sets: 4, reps: [10, 10, 10, 10], dose: 'reps', load: { weight: 50 } })).toEqual({ sets: '4 sets', work: '10 reps', load: '50' });
    expect(doseParts({ sets: 1, reps: [1], dose: 'distance', amount: 400 }).work).toBe('400 m');
    expect(doseParts({ sets: 1, reps: [1], dose: 'reps', amount: '10 reps' })).toEqual({ sets: '', work: '10 reps', load: '' });
    expect(doseParts({ sets: 1, reps: [1, 1], dose: 'distance', amount: '40 m', load: { weight: 50 } }).work).toBe('40 m');
    expect(doseParts({ sets: 3, reps: [1, 1, 1], dose: 'time', amount: 30 }).work).toBe('30 s');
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
    expect(blockHead({ kind: 'finisher', formatId: 'fortime', formatName: 'For Time (race order)', exercises: [{}] })).toBe('For Time · race order');
    expect(blockHead({ kind: 'main', formatId: 'superset', formatName: 'Superset', exercises: [{}, {}] })).toBe('Superset');
  });
});
