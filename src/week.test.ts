import { describe, expect, it } from 'vitest';
import { DATA, type AppState, type Profile } from './engine';
import { TIMING, estimateMinutes } from './timing';
import { buildWeek, defaultTrainingDays, preferredTypesOf, regenerateRemaining, settingsKey } from './week';

const profile = (o: Partial<Profile> = {}): Profile => ({
  units: 'lb', bodyweight: 180, bags: [{ id: 'a', name: 'Bag', weight: 50, handles: true, adjustable: false }],
  kettlebells: [], experience: 2, programId: 'hybrid', startDate: '2026-10-01', daysPerWeek: 3, sessionMinutes: 45,
  excluded: [], painAreas: [], unlockAdvanced: false, trainingDays: [0, 2, 4], preferredTypes: ['strength', 'emom', 'run'], ...o,
});
const empty = (): AppState => ({ patterns: {}, paused: {}, weekSetAdj: 0, log: [] });

describe('week plan', () => {
  const week = buildWeek(DATA, profile(), empty(), '2026-11-04');
  it('spreads training days and rests the others', () => {
    expect(week.weekStart).toBe('2026-11-02');
    expect(week.days.filter(d => d.rest).map(d => d.weekday)).toEqual([1, 3, 5, 6]);
    expect(week.days.filter(d => !d.rest).map(d => d.type)).toEqual(['strength', 'emom', 'run']);
  });
  it('builds each lifting day to about the chosen duration and the chosen format', () => {
    const strength = week.days[0].session!;
    const emom = week.days[2].session!;
    for (const s of [strength, emom]) {
      const est = estimateMinutes(s);
      expect(est).toBeGreaterThan(45 * 0.9);
      expect(est).toBeLessThan(45 * 1.1);
      expect(s.minutes).toBe(Math.round(est));
    }
    expect(emom.finisher?.formatId).toBe('emom');
    expect(week.days[4].session).toBeUndefined();
    expect(week.days[4].minutes).toBe(45);
  });
  it('rotates a longer list of types, including a 30 minute day', () => {
    const p = profile({ sessionMinutes: 30, trainingDays: [0, 1, 2, 3], preferredTypes: ['amrap', 'chipper', 'tabata', 'jog'] });
    const w = buildWeek(DATA, p, empty(), '2026-11-02');
    expect(w.days.filter(d => !d.rest).map(d => d.type)).toEqual(['amrap', 'chipper', 'tabata', 'jog']);
    const amrap = w.days[0].session!;
    expect(amrap.finisher?.formatId).toBe('amrap');
    expect(estimateMinutes(amrap)).toBeGreaterThan(30 * 0.9);
    expect(estimateMinutes(amrap)).toBeLessThan(30 * 1.1);
    expect(TIMING.durationOptions).toContain(30);
    expect(TIMING.durationOptions).toContain(TIMING.defaultMinutes);
  });
  it('regenerating keeps a day that is already logged', () => {
    const done: AppState = { ...empty(), log: [{ id: '1', date: week.days[0].date, kind: 'session', session: week.days[0].session }] };
    const changed = profile({ preferredTypes: ['ruck', 'amrap', 'fortime'], sessionMinutes: 60 });
    const next = regenerateRemaining(week, DATA, changed, done, '2026-11-04');
    expect(next.days[0].type).toBe('strength');
    expect(next.days[0].session?.items.map(i => i.exerciseId)).toEqual(week.days[0].session?.items.map(i => i.exerciseId));
    expect(next.days[2].type).not.toBe('emom');
    expect(next.signature).toBe(settingsKey(changed));
  });
  it('settings remember duration, days and types', () => {
    expect(defaultTrainingDays(4)).toEqual([0, 1, 3, 4]);
    expect(preferredTypesOf(profile({ preferredTypes: [] }))).toContain('strength');
    expect(settingsKey(profile())).not.toBe(settingsKey(profile({ sessionMinutes: 30 })));
    expect(settingsKey(profile())).not.toBe(settingsKey(profile({ trainingDays: [0, 3] })));
  });
});
