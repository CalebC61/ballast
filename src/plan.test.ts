import { describe, expect, it } from 'vitest';
import { migrateProfile, migrateState, migrateToday } from './migrate';
import { formatDist, haversine, loggedReps, paceText, styleReps, tally } from './plan';
import type { Session } from './engine';

describe('saved data migration', () => {
  const legacyProfile = {
    units: 'lb', bodyweight: 190, bags: [{ id: 'a', name: 'Small', weight: 40, handles: true, adjustable: false }],
    kettlebells: [], experience: 2, programId: 'hybrid', startDate: '2026-10-01', daysPerWeek: 4, sessionMinutes: 45,
    excluded: ['x'], painAreas: [], unlockAdvanced: false,
  };
  it('keeps an existing profile and fills new fields', () => {
    const p = migrateProfile(legacyProfile)!;
    expect(p.bodyweight).toBe(190);
    expect(p.bags[0].weight).toBe(40);
    expect(p.excluded).toEqual(['x']);
    expect(p.favorites).toEqual([]);
    expect(p.kbSandbags).toEqual([]);
    expect(p.units).toBe('lb');
  });
  it('does not invent a profile when nothing is stored', () => {
    expect(migrateProfile(null)).toBeNull();
  });
  it('keeps the training log when upgrading state', () => {
    const s = migrateState({ patterns: {}, paused: {}, weekSetAdj: 0, log: [{ id: 'abc', date: '2026-11-02', kind: 'session' }] });
    expect(s.log).toHaveLength(1);
    expect(s.log[0].id).toBe('abc');
    expect(s.workouts).toEqual([]);
  });
  it('drops a draft workout that has no blocks and keeps a current one', () => {
    expect(migrateToday({ session: { items: [] }, results: {}, extraExclude: [], readiness: 'normal', minutes: 45 })).toBeNull();
    const session = { blocks: [{ id: 'warmup', exercises: [] }] } as Session;
    expect(migrateToday({ session, results: undefined, extraExclude: undefined, readiness: 'normal', minutes: 40 })?.session.blocks).toHaveLength(1);
  });
});

describe('workout math', () => {
  it('builds straight, pyramid and reverse rep schemes', () => {
    expect(styleReps(4, 8, 'straight')).toEqual([8, 8, 8, 8]);
    expect(styleReps(5, 12, 'pyramid')).toEqual([8, 10, 12, 10, 8]);
    expect(styleReps(4, 12, 'reverse')).toEqual([12, 10, 8, 6]);
  });
  it('counts only logged working sets toward volume', () => {
    const session = { blocks: [
      { id: 'm', kind: 'main', formatId: 'strength', exercises: [{ exerciseId: 'e', sets: 2, reps: [8, 8], dose: 'reps' }] },
      { id: 'w', kind: 'warmup', formatId: 'flow', exercises: [{ exerciseId: 'w', sets: 1, reps: [8], dose: 'reps' }] },
      { id: 'f', kind: 'finisher', formatId: 'amrap', exercises: [{ exerciseId: 'a', sets: 3, reps: [10], dose: 'reps' }] },
    ] } as Session;
    const t = tally(session, { 'm:0:0': { reps: 8, weight: 50, logged: true }, 'm:0:1': { reps: 8, weight: 50, logged: false } });
    expect(t).toEqual({ volume: 400, logged: 1, planned: 2 });
    expect(loggedReps(undefined)).toBeNull();
    expect(loggedReps([8, 8])).toEqual([8, 8]);
  });
  it('turns a gps trace into distance and pace', () => {
    const meters = haversine({ lat: 33.45, lng: -112.07 }, { lat: 33.46, lng: -112.07 });
    expect(meters).toBeGreaterThan(1000);
    expect(meters).toBeLessThan(1200);
    expect(formatDist(1609.344, 'lb')).toBe('1.00 mi');
    expect(paceText(1609.344, 600, 'lb')).toBe('10:00 /mi');
  });
});
