import { describe, expect, it } from 'vitest';
import { DATA, adapt, buildPlanned, exById, type Profile } from './index';
import { buildWeekPlan, goalOf, hardCap, isHard, templateKinds } from './weekplan';
import { goalChips, intervalPair, selectFormat, tabataPlan } from './select';
import { defaultRuckLoad, ruckCapLb, stepRuck, stepRunMinutes } from './cardio';
import { deloadVolumes, needsAutoDeload, scheduledDeload } from './deload';
import { classifyJump } from './loadstep';
import { modelMinutes, toleranceMinutes, withinDuration } from './time';
import type { AppState, Goal, SessionCode } from './types';

const prof = (o: Partial<Profile> = {}): Profile => ({
  units: 'lb', bodyweight: 180, bags: [{ id: 'a', name: 'Bag', weight: 40, handles: true, adjustable: false }],
  kettlebells: [], experience: 2, programId: 'hybrid', startDate: '2026-10-01', daysPerWeek: 4, sessionMinutes: 45,
  excluded: [], painAreas: [], unlockAdvanced: true, goal: 'general', variety: 'strict', preferredTypes: [], ...o,
});
const empty = (): AppState => ({ patterns: {}, paused: {}, weekSetAdj: 0, log: [] });
const GOALS: Goal[] = ['general', 'strength', 'hybrid', 'ruck'];

describe('duration model', () => {
  const targets = [20, 30, 45, 60, 90];
  it('lands every level, goal, and week length inside the tolerance, including 20 and 90', () => {
    for (const level of [1, 2, 3] as const) for (const goal of GOALS) for (const days of [2, 3, 4, 5, 6]) for (const minutes of targets) {
      const kinds = templateKinds(goal, days);
      for (const code of kinds) {
        const session = buildPlanned(DATA, prof({ experience: level, goal, daysPerWeek: days }), empty(), { date: '2026-11-02', minutes, code });
        const est = modelMinutes(session);
        expect(withinDuration(est, minutes), `${goal} L${level} ${days}d ${code} ${minutes} -> ${est}`).toBe(true);
      }
    }
  });
  it('keeps 60 minutes at least 52 and 30 minutes at most 33', () => {
    for (const code of ['S', 'C', 'I', 'E', 'H'] as SessionCode[]) {
      expect(modelMinutes(buildPlanned(DATA, prof(), empty(), { date: '2026-11-02', minutes: 60, code }))).toBeGreaterThanOrEqual(52);
      expect(modelMinutes(buildPlanned(DATA, prof(), empty(), { date: '2026-11-02', minutes: 30, code }))).toBeLessThanOrEqual(33);
    }
    expect(toleranceMinutes(30)).toBe(1);
    expect(toleranceMinutes(60)).toBe(1);
  });
});

describe('week templates', () => {
  it('follows the goal template, rests, and respects hard-day rules', () => {
    for (const level of [1, 2, 3] as const) for (const goal of GOALS) for (const days of [2, 3, 4, 5, 6]) {
      const week = buildWeekPlan(prof({ experience: level, goal, daysPerWeek: days, trainingDays: undefined }), '2026-11-04', { minutes: 45, loadPct: 0.1 });
      const got = week.days.filter(d => d.kind !== 'X').map(d => d.kind);
      const wanted = templateKinds(goal, days);
      if (level >= 2) expect(got).toEqual(wanted);
      expect(week.days.some(d => d.kind === 'X')).toBe(true);
      let streak = 0;
      for (const d of week.days) {
        streak = d.hard ? streak + 1 : 0;
        expect(streak).toBeLessThanOrEqual(2);
      }
      for (let i = 1; i < week.days.length; i++) {
        const a = week.days[i - 1].kind, b = week.days[i].kind;
        const impact = (k: string) => k === 'I' || k === 'H' || k === 'L';
        if (impact(a) && impact(b)) throw new Error(`${goal} ${days} ${a}${b}`);
      }
      const hardCond = week.days.filter(d => d.kind === 'C' || d.kind === 'I' || d.kind === 'H').length;
      expect(hardCond).toBeLessThanOrEqual(hardCap(level, days));
      expect(isHard('L', 45, 0.1)).toBe(false);
      expect(isHard('L', 60, 0.1)).toBe(true);
    }
  });
});

describe('format choice', () => {
  it('uses goal defaults when nothing is ticked', () => {
    expect(goalChips('general')).toContain('emom');
    expect(goalOf(prof({ goal: undefined, programId: 'hybrid', preferredTypes: [] }))).toBe('hybrid');
    expect(goalChips('hybrid')).toContain('run');
  });
  it('stays on EMOM for twelve weeks when that is the only strict choice, and the parameters change', () => {
    const ids = new Set<string>();
    const minutes = new Set<number>();
    for (let w = 0; w < 12; w++) for (const slot of ['S', 'C'] as const) {
      const pick = selectFormat({ slot, level: 2, preferred: ['emom'], variety: 'strict', seed: `2026-11-${w}-${slot}` });
      expect(['emom', 'e2mom', 'deathby']).toContain(pick.id);
      ids.add(pick.id + pick.stations);
      minutes.add(pick.minutes);
    }
    expect(minutes.size).toBeGreaterThan(1);
    expect(ids.size).toBeGreaterThan(1);
  });
  it('falls back to run intervals when a conditioning day only allows running', () => {
    const pick = selectFormat({ slot: 'C', level: 2, preferred: ['run'], variety: 'strict', seed: 'run-only' });
    expect(pick.id).toBe('run_intervals');
    expect(pick.reason).toBe('PREF_FALLBACK');
  });
  it('keeps beginners off advanced formats and uses a 1:2 to 1:3 interval', () => {
    for (const slot of ['S', 'C', 'I', 'H'] as const) {
      const pick = selectFormat({ slot, level: 1, preferred: [], variety: 'mix', goal: 'hybrid', seed: slot });
      expect(['chipper', 'deathby', 'tabata', 'fullsim']).not.toContain(pick.id);
    }
    const pair = intervalPair(1, 0);
    expect(pair.restSec / pair.workSec).toBeGreaterThanOrEqual(2);
    expect(pair.restSec / pair.workSec).toBeLessThanOrEqual(3);
  });
  it('builds Tabata as 8-round circuits with a 2 minute break and no overhead work', () => {
    const t = tabataPlan(3);
    expect(t.roundsPerCircuit).toBeLessThanOrEqual(8);
    expect(t.restBetweenSec).toBe(120);
    expect(t.banOverhead).toBe(true);
    expect(t.banPatterns).toContain('shoulder');
    expect(t.circuits).toBeGreaterThan(1);
  });
});

describe('run, ruck, deload, load step', () => {
  it('keeps default ruck load at or under a third of bodyweight', () => {
    for (let bw = 90; bw <= 300; bw += 5) for (const level of [1, 2, 3] as const) {
      expect(defaultRuckLoad(bw, level)).toBeLessThanOrEqual(ruckCapLb(bw) + 1e-6);
    }
  });
  it('does not raise load and distance in the same week, steps 5 lb, and holds after two slow rucks', () => {
    const dist = stepRuck({ bwLb: 180, loadLb: 20, miles: 2, goodWeeks: 2, slowRucks: 0, progress: 'distance' });
    expect(dist.distanceChanged).toBe(true);
    expect(dist.loadChanged).toBe(false);
    const load = stepRuck({ bwLb: 180, loadLb: 20, miles: 3, goodWeeks: 2, slowRucks: 0, progress: 'load' });
    expect(load.loadLb - 20).toBeCloseTo(5, 5);
    expect(load.miles).toBeLessThan(3);
    const slow = stepRuck({ bwLb: 180, loadLb: 30, miles: 3, goodWeeks: 3, slowRucks: 2, progress: 'load' });
    expect(slow.loadLb).toBeLessThanOrEqual(30);
  });
  it('raises run volume by at most 10%, except after a cut-back, and never by more than 30%', () => {
    expect(stepRunMinutes(40, false)).toBeLessThanOrEqual(44);
    expect(stepRunMinutes(40, true)).toBe(28);
    const back = stepRunMinutes(28, false, true);
    expect(back).toBeLessThanOrEqual(Math.round(28 * 1.3));
    expect(stepRunMinutes(100, false)).toBeLessThanOrEqual(130);
  });
  it('schedules deloads, fires the autoregulated triggers, and cuts volume to 70% or less', () => {
    expect(scheduledDeload(1, 6)).toBe(true);
    expect(scheduledDeload(1, 5)).toBe(false);
    expect(scheduledDeload(2, 5)).toBe(true);
    expect(scheduledDeload(3, 4)).toBe(true);
    expect(needsAutoDeload({ hardWeeks: 2, beatDays: 0, anchorPain: false, anchorsMissing: 0 })).toBe(true);
    expect(needsAutoDeload({ hardWeeks: 0, beatDays: 2, anchorPain: false, anchorsMissing: 0 })).toBe(true);
    expect(needsAutoDeload({ hardWeeks: 0, beatDays: 0, anchorPain: true, anchorsMissing: 0 })).toBe(true);
    const cut = deloadVolumes(3, 20, 40);
    expect(cut.sets).toBeLessThanOrEqual(3 * 0.7);
    expect(cut.condMin).toBeLessThanOrEqual(20 * 0.7);
    expect(cut.runMin).toBeLessThanOrEqual(40 * 0.7);
    const p = prof();
    const session = buildPlanned(DATA, p, empty(), { date: '2026-11-02', minutes: 45, code: 'S' });
    const item = session.items.find(i => i.reps.length)!;
    const rated = [{ exerciseId: item.exerciseId, ladder: item.ladder, repsDone: item.reps, rating: 'easy' as const }];
    const held = adapt(DATA, p, empty(), { ...session, deload: true }, rated);
    const moved = adapt(DATA, p, empty(), { ...session, deload: false }, rated);
    expect(held.patterns[item.ladder].rung).toBeLessThanOrEqual(moved.patterns[item.ladder].rung);
  });
  it('blocks a load jump over 10% unless it is the one available step under 15%', () => {
    expect(classifyJump(1, 1.09)).toBe('ok');
    expect(classifyJump(1, 1.12)).toBe('big');
    expect(classifyJump(1, 1.2)).toBe('block');
    const p = prof();
    const session = buildPlanned(DATA, p, empty(), { date: '2026-11-02', minutes: 45, code: 'S' });
    const item = session.items.find(i => i.load && i.eli)!;
    const st = adapt(DATA, p, empty(), session, [{ exerciseId: item.exerciseId, ladder: item.ladder, repsDone: item.reps.map(() => 99), rating: 'right' }]);
    const ps = st.patterns[item.ladder];
    if (ps?.lastEli && item.eli && ps.weight !== item.load!.weight) {
      const ratio = ps.lastEli / item.eli;
      expect(ratio).toBeLessThanOrEqual((ps.bigJump ? 1.15 : 1.1) + 1e-9);
    }
  });
  it('keeps a strength day small and warmed up, and an easy day on a 4-day week', () => {
    const session = buildPlanned(DATA, prof({ daysPerWeek: 4 }), empty(), { date: '2026-11-02', minutes: 45, code: 'S' });
    const work = session.blocks.filter(b => b.kind === 'main' || b.kind === 'finisher').flatMap(b => b.exercises);
    expect(work.length).toBeGreaterThan(0);
    expect(work.length).toBeLessThanOrEqual(6);
    expect(session.blocks.find(b => b.kind === 'warmup')?.exercises.length).toBeGreaterThan(0);
    const short = buildPlanned(DATA, prof(), empty(), { date: '2026-11-02', minutes: 30, code: 'S' });
    expect(short.blocks.filter(b => b.kind === 'main' || b.kind === 'finisher').flatMap(b => b.exercises).length).toBeLessThanOrEqual(4);
    expect(modelMinutes(session)).toBeGreaterThan(modelMinutes(short) + 8);
    const week = buildWeekPlan(prof({ daysPerWeek: 4, goal: 'general' }), '2026-11-04');
    expect(week.days.some(d => d.kind === 'E' || d.kind === 'R')).toBe(true);
    const three = buildWeekPlan(prof({ daysPerWeek: 3, goal: 'general' }), '2026-11-04').days.filter(d => d.kind !== 'X');
    const five = buildWeekPlan(prof({ daysPerWeek: 5, goal: 'general' }), '2026-11-04').days.filter(d => d.kind !== 'X');
    expect(five.length).toBeGreaterThan(three.length);
  });
});
