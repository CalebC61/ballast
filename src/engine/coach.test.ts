import { describe, expect, it } from 'vitest';
import { DATA, buildSession, exById, type AppState, type Profile, type Session } from './index';
import { coachProblems, legStreak, metconCap } from './coach';
import { PRESETS, buildPreset } from '../presets';
import { modelMinutes, withinDuration } from './time';

const profile = (): Profile => ({
  units: 'lb', bodyweight: 180, bags: [{ id: 'a', name: 'Bag', weight: 50, handles: true, adjustable: false }],
  kettlebells: [], experience: 2, programId: 'hybrid', startDate: '2026-10-01', daysPerWeek: 4, sessionMinutes: 45,
  excluded: [], painAreas: [], unlockAdvanced: true, goal: 'general', preferredTypes: ['strength'],
});
const state = (): AppState => ({ patterns: {}, paused: {}, weekSetAdj: 0, log: [] });

function shell(over: Partial<Session>): Session {
  return {
    kind: 'full', date: '2026-11-02', dayName: 'Test', programId: 'hybrid', blockName: 'Base', week: 1, deload: false,
    readiness: 'normal', minutes: 40, items: [], why: 'Strength day. Push and pull stay apart, and the warm-up matches the main work.', reasons: [],
    blocks: [], ...over,
  };
}

describe('a generated workout passes a coach check', () => {
  it('rejects a 50-minute AMRAP, grip-then-carry, and a cold start', () => {
    const amrap = shell({
      blocks: [{ id: 'f', kind: 'finisher', title: 'WOD', formatId: 'amrap', formatName: 'AMRAP', summary: '50 min', howTo: ['Go'], clock: { mode: 'amrap', minutes: 50 }, exercises: [] }],
    });
    expect(coachProblems(amrap)).toContain('long-metcon');
    expect(metconCap('amrap')).toBeLessThanOrEqual(20);
    const grip = shell({
      blocks: [
        { id: 'w', kind: 'warmup', title: 'Warm-up', formatId: 'flow', formatName: 'Warm-up', summary: 'easy', howTo: ['Move'], clock: { mode: 'countup', minutes: 5 }, exercises: [{ exerciseId: 'bent_over_row', name: 'Row', sets: 1, reps: [8], dose: 'reps', cue: '' }] },
        { id: 'a', kind: 'main', title: 'A', formatId: 'strength', formatName: 'Straight sets', summary: 'sets', howTo: ['Pull'], clock: { mode: 'rest', minutes: 2 }, exercises: [{ exerciseId: 'bent_over_row', name: 'Bent-Over Row', sets: 4, reps: [6, 6, 6, 6], dose: 'reps', cue: '' }] },
        { id: 'b', kind: 'main', title: 'B', formatId: 'strength', formatName: 'Straight sets', summary: 'sets', howTo: ['Carry'], clock: { mode: 'rest', minutes: 2 }, exercises: [{ exerciseId: 'farmer_carry_handles', name: 'Farmer Carry', sets: 3, reps: [1, 1, 1], dose: 'distance', cue: '' }] },
      ],
    });
    expect(exById(DATA, 'bent_over_row')?.hold).toBe('handles');
    expect(coachProblems(grip)).toContain('grip-carry');
    expect(legStreak([true, true, true, false])).toBe(3);
    expect(legStreak([true, false, true, true])).toBe(2);
  });

  it('full sessions and conditioning sessions come out plausible and inside the time', () => {
    for (const kind of ['full', 'wod'] as const) for (const minutes of [30, 45, 60]) {
      const session = buildSession(DATA, profile(), state(), { date: '2026-11-02', readiness: 'normal', minutes, kind });
      expect(coachProblems(session), coachProblems(session).join()).toEqual([]);
      expect(session.why.length).toBeGreaterThan(12);
      expect(withinDuration(modelMinutes(session), minutes)).toBe(true);
      for (const b of session.blocks) if (b.formatId === 'amrap') expect(b.clock.minutes).toBeLessThanOrEqual(20);
    }
  });
});

describe('presets', () => {
  it('each preset is a non-empty workout fitted to the default time', () => {
    for (const preset of PRESETS) {
      const session = buildPreset(DATA, profile(), state(), { id: preset.id, date: '2026-11-04', minutes: 45 });
      const moves = session.blocks.filter(b => b.kind !== 'cooldown').flatMap(b => b.exercises);
      expect(moves.length).toBeGreaterThan(0);
      expect(session.why.length).toBeGreaterThan(12);
      expect(withinDuration(modelMinutes(session), 45)).toBe(true);
      expect(coachProblems(session)).toEqual([]);
      for (const it of session.items) if (it.load) expect(it.load.weight).toBe(50);
    }
  });

  it('shuffle changes which exercises show up', () => {
    for (const preset of PRESETS) {
      const lists = [1, 2, 3, 4, 5, 6].map(seed => buildPreset(DATA, profile(), state(), { id: preset.id, date: '2026-11-04', minutes: 45, seed }).blocks.flatMap(b => b.exercises.map(e => e.exerciseId)).join('|'));
      expect(new Set(lists).size).toBeGreaterThan(1);
    }
  });

  it('a beat-up preset drops ballistic work, and a recent run lightens the legs', () => {
    const beat = buildPreset(DATA, profile(), state(), { id: 'full', date: '2026-11-04', minutes: 45, readiness: 'beat' });
    for (const it of beat.items) expect(exById(DATA, it.exerciseId)?.ballistic).not.toBe(true);
    const ran = state();
    ran.log.push({ id: 'run', date: '2026-11-03', kind: 'offplan', offplan: { type: 'Run', minutes: 50, effort: 'moderate', distanceM: 8000 } });
    const fresh = buildPreset(DATA, profile(), state(), { id: 'full', date: '2026-11-04', minutes: 45 });
    const tired = buildPreset(DATA, profile(), ran, { id: 'full', date: '2026-11-04', minutes: 45 });
    expect(tired.reasons).toContain('LEGS_EASY');
    expect(lowerSetsSafe(tired)).toBeLessThanOrEqual(lowerSetsSafe(fresh));
    expect(tired.why.toLowerCase()).toContain('leg');
  });
});

function lowerSetsSafe(session: Session) {
  return session.items.reduce((n, it) => n + (['squat', 'hinge', 'lunge'].includes(exById(DATA, it.exerciseId)?.pattern ?? '') ? it.sets : 0), 0);
}
