import { describe, expect, it } from 'vitest';
import { DATA, buildSession, type Profile, type Session, type SessionCode } from './engine';
import { workoutName } from './names';
import { sessionFromPicks } from './plan';
import { emptyState } from './today';
import { buildWeek, regenerateDay, regenerateWeek } from './week';

function profile(programId = 'foundation'): Profile {
  return {
    units: 'lb', bodyweight: 180,
    bags: [{ id: 'a', name: 'Sandbag', weight: 60, handles: true, adjustable: false }],
    kettlebells: [], experience: 2, programId, startDate: '2026-10-01',
    daysPerWeek: 3, sessionMinutes: 45, trainingDays: [0, 2, 4],
    excluded: [], painAreas: [], unlockAdvanced: true, goal: 'general', variety: 'strict',
    preferredTypes: ['strength', 'emom'],
  };
}

function session(moves: { id: string; sets: number }[], kind: 'full' | 'wod' = 'full', format = 'strength', code?: SessionCode): Session {
  const items = moves.map((move, index) => ({
    slot: index ? 'extra' : 'primary', exerciseId: move.id, name: move.id, ladder: move.id,
    sets: move.sets, reps: Array(move.sets).fill(8), dose: 'reps' as const, reasons: [], anchor: index === 0,
  }));
  return {
    kind, code, date: '2026-11-02', dayName: 'Template', programId: 'foundation', blockName: 'Base', week: 1, deload: false,
    readiness: 'normal', minutes: 45, items, why: '', reasons: [],
    blocks: [{
      id: 'm', kind: kind === 'wod' ? 'finisher' : 'main', title: 'Work', formatId: format, formatName: format, summary: '', howTo: [],
      clock: { mode: 'rest', minutes: 10 },
      exercises: moves.map(move => ({ exerciseId: move.id, name: move.id, sets: move.sets, reps: Array(move.sets).fill(8), dose: 'reps' as const, cue: '' })),
    }],
  };
}

describe('workout names follow the session', () => {
  it('names a push-heavy session as a push day', () => {
    const name = workoutName(session([{ id: 'sandbag_floor_press', sets: 4 }, { id: 'bent_over_row', sets: 1 }]), 0);
    expect(name).toMatch(/Push|Press/);
    expect(name.length).toBeLessThanOrEqual(18);
  });

  it('names a leg session as legs or lower body', () => {
    const name = workoutName(session([{ id: 'front_loaded_squat', sets: 4 }]), 0);
    expect(name).toMatch(/Legs|Lower/);
    expect(workoutName(session([{ id: 'sandbag_deadlift', sets: 3 }, { id: 'bear_hug_carry', sets: 3 }]), 0)).toMatch(/Hinge|Posterior|Carry/);
  });

  it('names conditioning as an engine day and a Hyrox race as a Hyrox day', () => {
    const piece = session([{ id: 'front_loaded_squat', sets: 2 }, { id: 'bent_over_row', sets: 2 }], 'wod', 'emom', 'C');
    expect(workoutName(piece, 0)).toMatch(/Engine|Conditioning|EMOM|AMRAP|Intervals/);
    const race = session([{ id: 'front_loaded_squat', sets: 2 }], 'wod', 'racesim', 'H');
    race.programId = 'hybrid';
    expect(workoutName(race, 0, 'hybrid')).toMatch(/Hyrox Sim|Race Sim/);
    const engine = session([{ id: 'bent_over_row', sets: 2 }], 'wod', 'intervals', 'I');
    engine.programId = 'engine';
    expect(workoutName(engine, 0, 'engine')).toMatch(/Intervals|Engine/);
  });

  it('keeps a generated week free of duplicate names', () => {
    const week = buildWeek(DATA, profile(), emptyState(), '2026-11-02');
    const names = week.days.filter(day => !day.rest).map(day => day.session?.dayName ?? day.type);
    expect(names.length).toBeGreaterThan(1);
    expect(new Set(names).size).toBe(names.length);
    expect(names.every(name => name.length <= 18 && !name.includes('+'))).toBe(true);
    expect(names.join(' ')).toMatch(/Push|Pull|Legs|Lower|Upper|Full Body|Hinge|Posterior|Engine|Intervals|EMOM|AMRAP|Ruck|Run|Carry/);
  });

  it('regenerate renames a day when its exercises change', () => {
    const p = profile();
    const week = buildWeek(DATA, p, emptyState(), '2026-11-02');
    const open = week.days.find(day => day.session && day.session.items.length)!;
    const beforeKey = open.session!.items.map(item => item.exerciseId).join('|');
    const next = regenerateWeek(week, DATA, p, emptyState(), 4242);
    const after = next.days.find(day => day.date === open.date)!.session!;
    expect(after.items.map(item => item.exerciseId).join('|')).not.toBe(beforeKey);
    expect(after.dayName).not.toBe(open.session!.dayName);
    expect(after.dayName.length).toBeLessThanOrEqual(18);
    const one = regenerateDay(week, DATA, p, emptyState(), open.date, 77);
    const renamed = one.days.find(day => day.date === open.date)!.session!;
    expect(renamed.items.map(item => item.exerciseId).join('|')).not.toBe(beforeKey);
    expect(renamed.dayName).not.toBe(open.session!.dayName);
  });

  it('keeps a custom name and a renamed workout', () => {
    const p = profile();
    const custom = sessionFromPicks(DATA, p, emptyState(), '2026-11-02', ['sandbag_floor_press', 'bent_over_row'], 'Saturday Special');
    expect(custom.dayName).toBe('Saturday Special');
    const week = buildWeek(DATA, p, emptyState(), '2026-11-02');
    const day = week.days.find(entry => entry.session)!;
    day.session = { ...custom, date: day.date };
    day.type = 'custom';
    const next = regenerateWeek(week, DATA, p, emptyState(), 99);
    expect(next.days.find(entry => entry.date === day.date)?.session?.dayName).toBe('Saturday Special');
    const built = buildSession(DATA, p, emptyState(), { date: '2026-11-04', readiness: 'normal', minutes: 45 });
    built.dayName = 'User Title';
    built.nameLocked = true;
    expect(workoutName(built, 3)).toBe('User Title');
  });
});
