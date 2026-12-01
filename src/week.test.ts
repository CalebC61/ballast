import { describe, expect, it } from 'vitest';
import { DATA, type AppState, type Profile } from './engine';
import { TIMING, estimateMinutes } from './timing';
import { buildWeek, defaultTrainingDays, exerciseKey, legWarning, moveOpenDay, preferredTypesOf, regenerateDay, regenerateRemaining, regenerateWeek, settingsKey, typeLabel } from './week';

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
    expect(week.days.filter(d => !d.rest).map(d => d.type)).toEqual(['intervals', 'strength', 'racesim']);
  });
  it('builds each lifting day to about the chosen duration and the chosen format', () => {
    const strength = week.days[2].session!;
    for (const s of [strength]) {
      const est = estimateMinutes(s);
      expect(Math.abs(est - s.minutes)).toBeLessThan(1.5);
      expect(est).toBeGreaterThan(20);
    }
    expect(week.days[4].session?.kind).toBe('wod');
    expect(week.days[4].minutes).toBeGreaterThan(20);
  });
  it('rotates a longer list of types, including a 30 minute day', () => {
    const p = profile({ sessionMinutes: 30, trainingDays: [0, 1, 2, 3], preferredTypes: ['amrap', 'chipper', 'tabata', 'jog'] });
    const w = buildWeek(DATA, p, empty(), '2026-11-02');
    expect(w.days.filter(d => !d.rest).map(d => d.type)[1]).toBe('strength');
    const strength = w.days.find(d => d.type === 'strength')!.session!;
    expect(estimateMinutes(strength)).toBeGreaterThanOrEqual(strength.minutes - 3);
    expect(estimateMinutes(strength)).toBeLessThanOrEqual(strength.minutes + 3);
    expect(TIMING.durationOptions).toContain(30);
    expect(TIMING.durationOptions).toContain(TIMING.defaultMinutes);
  });
  it('regenerating keeps a day that is already logged', () => {
    const done: AppState = { ...empty(), log: [{ id: '1', date: week.days[0].date, kind: 'session', session: week.days[0].session }] };
    const changed = profile({ preferredTypes: ['ruck', 'amrap', 'fortime'], sessionMinutes: 60 });
    const next = regenerateRemaining(week, DATA, changed, done, '2026-11-04');
    expect(next.days[0].type).toBe(week.days[0].type);
    expect(next.days[0].session?.items.map(i => i.exerciseId)).toEqual(week.days[0].session?.items.map(i => i.exerciseId));
    expect(next.days[2].type).toBe('strength');
    expect(next.signature).toBe(settingsKey(changed));
  });
  it('regenerates open days and leaves a finished day alone', () => {
    const logged = new Set([week.days[0].date]);
    const state = { ...empty(), log: [{ id: '1', date: week.days[0].date, kind: 'session' as const, session: week.days[0].session }] };
    const next = regenerateWeek(week, DATA, profile(), state, 4);
    expect(exerciseKey(next.days[0].session)).toBe(exerciseKey(week.days[0].session));
    expect(next.days.map(d => d.date)).toEqual(week.days.map(d => d.date));
    expect(next.days.map(d => d.type)).toEqual(week.days.map(d => d.type));
    const changed = next.days.some((d, i) => !logged.has(d.date) && exerciseKey(d.session) !== exerciseKey(week.days[i].session));
    expect(changed).toBe(true);
    expect(legWarning(next.days)).toBeNull();
  });
  it('regenerates one day without touching the others', () => {
    const target = week.days.find(d => d.session?.items.length);
    expect(target).toBeTruthy();
    const next = regenerateDay(week, DATA, profile(), empty(), target!.date, 8);
    expect(exerciseKey(next.days.find(d => d.date === target!.date)?.session)).not.toBe(exerciseKey(target!.session));
    for (const day of next.days) if (day.date !== target!.date) expect(exerciseKey(day.session)).toBe(exerciseKey(week.days.find(d => d.date === day.date)?.session));
  });
  it('moves an open workout and keeps a finished day locked', () => {
    const logged = new Set([week.days[0].date]);
    const open = week.days.filter(d => !d.rest && !logged.has(d.date));
    const moved = moveOpenDay(week, open[0].date, 1, logged);
    expect(exerciseKey(moved.week.days[0].session)).toBe(exerciseKey(week.days[0].session));
    expect(exerciseKey(moved.week.days.find(d => d.date === open[0].date)?.session)).toBe(exerciseKey(open[1].session));
    expect(exerciseKey(moved.week.days.find(d => d.date === open[1].date)?.session)).toBe(exerciseKey(open[0].session));
  });
  it('settings remember duration, days and types', () => {
    expect(defaultTrainingDays(4)).toEqual([0, 1, 3, 4]);
    expect(preferredTypesOf(profile({ preferredTypes: [], goal: 'general' }))).toContain('emom');
    expect(settingsKey(profile())).not.toBe(settingsKey(profile({ sessionMinutes: 30 })));
    expect(settingsKey(profile())).not.toBe(settingsKey(profile({ trainingDays: [0, 3] })));
    expect(typeLabel('deathby')).toBe('Death by');
    expect(typeLabel('carrymedley')).toBe('Carry medley');
    expect(typeLabel('ruckhybrid')).toBe('Ruck hybrid');
    expect(typeLabel('racesim')).toBe('Race sim');
    expect(preferredTypesOf(profile({ preferredTypes: ['strength', 'emom'] }))).toContain('strength');
  });
});
