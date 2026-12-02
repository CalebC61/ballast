import { describe, expect, it } from 'vitest';
import { DATA, buildSession, exById, isEligible, type AppState, type Profile } from './index';
import { coachProblems } from './coach';
import { ruckCapLb, ruckPrescription } from './cardio';
import { buildWeek } from '../week';

const state = (): AppState => ({ patterns: {}, paused: {}, weekSetAdj: 0, log: [] });

function profile(programId: string, extra: Partial<Profile> = {}): Profile {
  const prog = DATA.programs.find(p => p.id === programId)!;
  return {
    units: 'lb', bodyweight: 180,
    bags: [{ id: 'a', name: 'Sandbag', weight: 50, handles: true, adjustable: false }],
    kettlebells: [{ id: 'k', weight: 35 }],
    kbSandbags: [{ id: 's', weight: 40 }],
    experience: 2, programId, startDate: '2026-10-01',
    daysPerWeek: prog.daysPerWeek, sessionMinutes: 50,
    trainingDays: prog.daysPerWeek === 3 ? [0, 2, 4] : [0, 1, 3, 4],
    excluded: [], painAreas: [], unlockAdvanced: true,
    goal: prog.goal, variety: 'strict', preferredTypes: prog.formats ?? [],
    ...extra,
  };
}

describe('programs', () => {
  it('offers the six programs, each with a pitch, a split, and a deload', () => {
    expect(DATA.programs.map(p => p.name)).toEqual([
      'Foundation', 'Hyrox', 'Sandbag Strength', 'Ruck Ready', 'Engine', 'Hybrid Athlete',
    ]);
    for (const prog of DATA.programs) {
      expect(prog.pitch && prog.pitch.length).toBeGreaterThan(12);
      expect(prog.who && prog.who.length).toBeGreaterThan(8);
      expect(prog.split && prog.split.length).toBeGreaterThan(8);
      expect(prog.formats?.length).toBeGreaterThan(0);
      expect(prog.progression).toMatch(/10%/);
      expect(prog.deloadNote?.length).toBeGreaterThan(8);
      expect(prog.blocks.some(b => b.deload)).toBe(true);
      expect(prog.weeks).toBe(prog.blocks.reduce((s, b) => s + b.weeks, 0));
      expect(prog.dayTemplates.every(t => t.slots[0] === 'warmup' && t.slots.includes('finisher'))).toBe(true);
    }
  });

  it('each program builds a plausible week inside the lean session and the ruck cap', () => {
    expect(ruckCapLb(180)).toBe(60);
    for (const prog of DATA.programs) {
      const week = buildWeek(DATA, profile(prog.id), state(), '2026-11-04');
      const training = week.days.filter(d => !d.rest);
      expect(training.length, prog.id).toBe(prog.daysPerWeek);
      const sessions = training.map(d => d.session).filter(s => !!s);
      expect(sessions.length, prog.id).toBeGreaterThan(0);
      for (const session of sessions) {
        expect(coachProblems(session), `${prog.id} ${coachProblems(session).join()}`).toEqual([]);
        const work = session.blocks.filter(b => b.kind === 'main' || b.kind === 'finisher').flatMap(b => b.exercises);
        expect(work.length, prog.id).toBeGreaterThan(0);
        expect(work.length, prog.id).toBeLessThanOrEqual(session.minutes < 50 ? 6 : 7);
        expect(session.blocks.some(b => b.kind === 'warmup' && b.exercises.length > 0), prog.id).toBe(true);
        for (const ex of work) {
          const lib = exById(DATA, ex.exerciseId);
          if (lib?.equipment === 'kettlebell') expect(profile(prog.id).kettlebells.some(k => k.weight > 0)).toBe(true);
        }
      }
      const types = training.map(d => d.type);
      const allowed = new Set([...(prog.formats ?? []), 'strength', 'jog']);
      if (prog.id === 'engine') {
        expect(types.some(t => ['emom', 'amrap', 'tabata', 'intervals', 'e2mom'].includes(t)), prog.id).toBe(true);
        expect(types.some(t => t === 'run' || t === 'jog'), prog.id).toBe(false);
      }
      if (prog.id === 'sandbag') {
        expect(types.some(t => t === 'strength'), prog.id).toBe(true);
        expect(types.some(t => t === 'run' || t === 'jog'), prog.id).toBe(false);
      }
      if (prog.id === 'engine' || prog.id === 'sandbag') {
        for (const type of types) expect(allowed.has(type) || ['emom', 'amrap', 'tabata', 'intervals', 'e2mom', 'fortime', 'strength'].includes(type), `${prog.id} ${type}`).toBe(true);
      }
    }
  });

  it('dropping kettlebells keeps kettlebell moves out, and a shorter session is smaller', () => {
    const kb = { ...DATA.exercises[0], id: 'kb-only', equipment: 'kettlebell' as const, usesBag: true, needsHandles: true };
    const bare = profile('sandbag', { kettlebells: [], kbSandbags: [] });
    const owned = profile('sandbag');
    expect(isEligible(kb, bare, state(), '2026-11-04', 'normal', [])).toBe(false);
    expect(isEligible(kb, owned, state(), '2026-11-04', 'normal', [])).toBe(true);
    const short = buildSession(DATA, profile('foundation', { sessionMinutes: 30 }), state(), { date: '2026-11-04', readiness: 'normal', minutes: 30 });
    const long = buildSession(DATA, profile('foundation', { sessionMinutes: 50 }), state(), { date: '2026-11-04', readiness: 'normal', minutes: 50 });
    const count = (s: typeof short) => s.blocks.filter(b => b.kind === 'main' || b.kind === 'finisher').flatMap(b => b.exercises).length;
    expect(count(long)).toBeGreaterThanOrEqual(count(short));
    expect(count(short)).toBeLessThanOrEqual(4);
    const plated = profile('sandbag', { bags: [], kettlebells: [], kbSandbags: [], ruckPlates: [{ id: 'r', weight: 20 }] });
    expect(ruckPrescription(plated).load).toBe(20);
    const heavy = profile('sandbag', { bags: [], kettlebells: [], kbSandbags: [], ruckPlates: [{ id: 'r', weight: 200 }] });
    expect(ruckPrescription(heavy).load).toBeLessThan(200);
  });
});
