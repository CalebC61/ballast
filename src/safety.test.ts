import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { DATA, adapt, buildSession, exById, isEligible, ownedLoads, snapToBag, type AppState, type Profile, type Session } from './engine';
import { backupStamp, parseBackup, shouldPromptBackup, WEEK_MS } from './backup';
import { readinessScore } from './plan';
import { cardioDose, legCutFraction } from './crosstalk';
import { migrateToday } from './migrate';
import { progressWhenStrong } from './progress';
import { scaleSession } from './readiness';
import { resumeLive } from './resume';
import { readSettings, settingsSignature, writeSettings } from './settings';
import { swipeCommit } from './touch';
import { reshapeDuration } from './timing';
import { blankProfile, emptyState, type Today } from './today';

const profile = (o: Partial<Profile> = {}): Profile => ({
  ...blankProfile(),
  units: 'lb', bodyweight: 180,
  bags: [{ id: 'a', name: 'Bag', weight: 50, handles: true, adjustable: false }],
  experience: 2, programId: 'hybrid', startDate: '2026-10-01', sessionMinutes: 45,
  trainingDays: [0, 2, 4], preferredTypes: ['strength', 'emom', 'run'],
  ...o,
});
const state = (o: Partial<AppState> = {}): AppState => ({ ...emptyState(), ...o });

describe('backup', () => {
  const now = Date.parse('2026-12-01T12:00:00Z');
  it('asks once a week when there is history, and not before that', () => {
    expect(shouldPromptBackup(undefined, now, false)).toBe(false);
    expect(shouldPromptBackup(undefined, now, true)).toBe(true);
    expect(shouldPromptBackup(now - WEEK_MS + 1000, now, true)).toBe(false);
    expect(shouldPromptBackup(now - WEEK_MS, now, true)).toBe(true);
  });
  it('round-trips a backup and rejects a file that is not one', () => {
    const file = parseBackup({
      version: 1, exportedAt: '2026-12-01T00:00:00.000Z',
      profile: profile(), state: state({ log: [{ id: '1', date: '2026-11-01', kind: 'offplan', offplan: { type: 'Run', minutes: 20, effort: 'low' } }] }),
      today: null, week: null, run: null,
    });
    expect(file?.profile.bodyweight).toBe(180);
    expect(file?.state.log).toHaveLength(1);
    expect(parseBackup({ hello: 'nope' })).toBeNull();
    expect(parseBackup('nope')).toBeNull();
  });
  it('reads the phone copy when a manual backup was never stamped', () => {
    expect(backupStamp({}, JSON.stringify({ exportedAt: '2026-12-01T15:00:00.000Z' }))).toBe(Date.parse('2026-12-01T15:00:00.000Z'));
    expect(backupStamp({ lastBackupAt: 5 }, null)).toBe(5);
    expect(backupStamp({}, null)).toBeUndefined();
  });
});

describe('session resume', () => {
  const now = 1_700_000_000_000;
  const session = {
    kind: 'full', blocks: [{
      id: 'main1', kind: 'main', title: 'A', formatId: 'strength', formatName: 'Straight sets', summary: '', howTo: [],
      clock: { mode: 'rest', minutes: 1.5 }, restSec: 90, rounds: 3,
      exercises: [{ exerciseId: 'bear_hug_squat', name: 'Bear Hug Squat', sets: 3, reps: [8, 8, 8], dose: 'reps', load: { bagId: 'a', bagName: 'Bag', weight: 50, handles: true }, cue: '' }],
    }],
    date: '2026-12-01', dayName: 'Legs', programId: 'hybrid', blockName: 'Base', week: 1, deload: false,
    readiness: 'normal', minutes: 45, items: [], why: '', reasons: [],
  } as Session;
  const live: Today = {
    session, plan: session, results: {}, extraExclude: [], readiness: 'normal', minutes: 45, startedAt: now - 60_000,
    place: 'logging', openKey: 'main1:0', restUntil: now + 42_000, restFor: 'Bear Hug Squat',
    marks: { 'main1:0:0': { reps: 8, weight: 50, logged: true }, 'main1:0:1': { reps: 8, weight: 50, logged: false } },
  };

  it('comes back to the same exercise, the next set, and the rest still left', () => {
    const restored = migrateToday(JSON.parse(JSON.stringify(live)))!;
    expect(resumeLive(restored, now)).toEqual({ openKey: 'main1:0', setIndex: 1, restRemainingSec: 42, place: 'logging', partIndex: 0 });
  });
  it('drops a rest that finished while the phone was locked', () => {
    const restored = migrateToday({ ...live, restUntil: now - 1000 })!;
    expect(resumeLive(restored, now).restRemainingSec).toBe(0);
    expect(resumeLive(restored, now).setIndex).toBe(1);
  });
});

describe('owned loads', () => {
  it('prescribes only sandbag and kettlebell weights the user owns, including filler steps', () => {
    const p = profile({
      bags: [{ id: 'fill', name: 'Filler', weight: 0, handles: true, adjustable: true, minFill: 20, maxFill: 40, step: 10 }],
      kettlebells: [{ id: 'k', weight: 24 }],
    });
    const owned = new Set([...ownedLoads(p.bags, false).map(l => l.weight), 24]);
    const s = buildSession(DATA, p, state(), { date: '2026-11-02', readiness: 'normal', minutes: 45 });
    for (const item of s.items) if (item.load) expect(owned.has(item.load.weight)).toBe(true);
    for (const block of s.blocks) for (const ex of block.exercises) if (ex.load) expect(owned.has(ex.load.weight)).toBe(true);
    const warm = buildSession(DATA, profile(), state(), { date: '2026-11-02', readiness: 'normal', minutes: 45 });
    for (const ex of warm.blocks.find(b => b.kind === 'warmup')?.exercises ?? []) expect(ex.load).toBeUndefined();
  });
  it('programs handle moves with a kettlebell sandbag when that is what you own', () => {
    const p = profile({
      bags: [{ id: 'a', name: 'Bag', weight: 50, handles: false, adjustable: false }],
      kbSandbags: [{ id: 'ks', weight: 40 }],
    });
    const swing = exById(DATA, 'sandbag_swing')!;
    const row = exById(DATA, 'neutral_grip_row')!;
    expect(swing.equipment).toBe('kettlebell-sandbag');
    expect(isEligible(swing, p, state(), '2026-11-02', 'normal', [])).toBe(true);
    expect(isEligible(swing, profile({ bags: [{ id: 'a', name: 'Bag', weight: 50, handles: false, adjustable: false }], kbSandbags: [] }), state(), '2026-11-02', 'normal', [])).toBe(false);
    expect(snapToBag(swing, 1, p, DATA.factors)?.load).toMatchObject({ bagName: 'Kettlebell sandbag', weight: 40 });
    expect(snapToBag(row, 1, p, DATA.factors)?.load.bagName).toBe('Kettlebell sandbag');
    const plain = profile();
    expect(snapToBag(row, 1, plain, DATA.factors)?.load.bagName).not.toBe('Kettlebell sandbag');
  });
  it('does not call today already trained because some other day was logged', () => {
    const st = state({ log: [
      { id: 'a', date: '2026-11-30', kind: 'session' },
      { id: 'b', date: '2026-12-01', kind: 'offplan', offplan: { type: 'Ruck', minutes: 40, effort: 'moderate' } },
    ] });
    expect(readinessScore(st, '2026-12-02').label).not.toBe('Already trained');
    expect(readinessScore(state({ log: [{ id: 't', date: '2026-12-02', kind: 'session' }] }), '2026-12-02').label).toBe('Already trained');
  });
  it('uses a kettlebell when that is the only load owned', () => {
    const p = profile({ bags: [], kettlebells: [{ id: 'k', weight: 35 }] });
    const s = buildSession(DATA, p, state(), { date: '2026-11-02', readiness: 'normal', minutes: 45 });
    const loaded = s.items.filter(i => i.load);
    expect(loaded.length).toBeGreaterThan(0);
    for (const item of loaded) expect(item.load?.weight).toBe(35);
  });
  it('does not invent a heavier bag when the next load is not owned', () => {
    const p = profile();
    const base = buildSession(DATA, p, state(), { date: '2026-11-02', readiness: 'normal', minutes: 60 });
    const acc = base.items.find(i => i.dose === 'reps' && i.load && !i.anchor)!;
    const top = acc.reps.map(() => 99);
    const once = adapt(DATA, p, state(), base, [{ exerciseId: acc.exerciseId, ladder: acc.ladder, repsDone: top, rating: 'right' }]);
    const ps = once.patterns[acc.ladder];
    expect(ps.weight).toBe(acc.load!.weight);
    expect(ps.tempo).toBe(true);
    expect(ps.rung).toBe(DATA.ladders.find(l => l.id === acc.ladder)!.rungs.indexOf(acc.exerciseId));
    const twice = adapt(DATA, p, once, base, [{ exerciseId: acc.exerciseId, ladder: acc.ladder, repsDone: top, rating: 'right' }]);
    expect(twice.patterns[acc.ladder].reps.length).toBe(acc.reps.length + 1);
    expect(twice.patterns[acc.ladder].weight).toBe(acc.load!.weight);
  });
  it('steps tempo, then density, then a harder variation', () => {
    const common = { reps: [12, 12], lo: 8, hi: 12, rung: 1, rungMax: 4, anchor: false, extraSets: 0 };
    expect(progressWhenStrong({ ...common, tempo: false }).step).toBe('tempo');
    expect(progressWhenStrong({ ...common, tempo: true }).step).toBe('density');
    expect(progressWhenStrong({ ...common, tempo: true, extraSets: 1 }).step).toBe('variation');
    expect(progressWhenStrong({ ...common, tempo: true, extraSets: 1 }).rung).toBe(2);
  });
});

describe('readiness and duration', () => {
  const p = profile();
  const normal = buildSession(DATA, p, state(), { date: '2026-11-02', readiness: 'normal', minutes: 60 });
  it('fresh adds work and beat-up takes it off, including ballistic moves', () => {
    const fresh = buildSession(DATA, p, state(), { date: '2026-11-02', readiness: 'fresh', minutes: 60 });
    const beat = buildSession(DATA, p, state(), { date: '2026-11-02', readiness: 'beat', minutes: 60 });
    const sets = (s: Session) => s.items.reduce((a, i) => a + i.sets, 0);
    expect(sets(fresh)).toBeGreaterThan(sets(normal));
    expect(sets(beat)).toBeLessThan(sets(normal));
    expect(beat.items.every(i => !exById(DATA, i.exerciseId)!.ballistic)).toBe(true);
    const scaled = scaleSession(normal, 'beat', p);
    expect(scaled.items.every(i => !exById(DATA, i.exerciseId)!.ballistic)).toBe(true);
    expect(scaled.items.reduce((a, i) => a + i.sets, 0)).toBeLessThan(sets(normal));
  });
  it('refits duration only before the workout has started', () => {
    const shorter = reshapeDuration(normal, 30, undefined);
    expect(shorter).not.toBe(normal);
    expect(shorter.minutes).toBeLessThan(normal.minutes);
    expect(Math.abs(shorter.minutes - 30)).toBeLessThanOrEqual(1);
    expect(reshapeDuration(normal, 30, 123)).toBe(normal);
  });
});

describe('cardio and strength cross-talk', () => {
  const p = profile();
  const run = (date: string, minutes: number, distanceM: number): AppState => state({
    log: [{ id: 'r', date, kind: 'offplan', distanceM, offplan: { type: 'Run', minutes, effort: 'hard', distanceM } }],
  });
  it('a recent long run trims the next lower-body session', () => {
    const quiet = buildSession(DATA, p, state(), { date: '2026-11-04', readiness: 'normal', minutes: 60 });
    const tired = buildSession(DATA, p, run('2026-11-03', 50, 8000), { date: '2026-11-04', readiness: 'normal', minutes: 60 });
    const legs = (s: Session) => s.items.filter(i => ['squat', 'hinge', 'lunge'].includes(exById(DATA, i.exerciseId)!.pattern)).reduce((a, i) => a + i.sets, 0);
    expect(legCutFraction(run('2026-11-03', 50, 8000), '2026-11-04')).toBeGreaterThan(0);
    expect(legs(tired)).toBeLessThan(legs(quiet));
    expect(legCutFraction(run('2026-11-01', 50, 8000), '2026-11-04')).toBe(0);
  });
  it('a heavy leg day shortens the next run and ruck', () => {
    const legs: AppState = state({
      log: [{
        id: 's', date: '2026-11-03', kind: 'session',
        session: {
          ...buildSession(DATA, p, state(), { date: '2026-11-03', readiness: 'normal', minutes: 45 }),
        },
      }],
    });
    const easy = cardioDose(state(), '2026-11-04', 'run', 45);
    const next = cardioDose(legs, '2026-11-04', 'run', 45);
    const ruck = cardioDose(legs, '2026-11-04', 'ruck', 45, 40);
    expect(next.softened).toBe(true);
    expect(next.minutes).toBeLessThan(easy.minutes);
    expect(ruck.ruck).toBeLessThan(40);
    expect(cardioDose(legs, '2026-11-06', 'run', 45).softened).toBe(false);
  });
});

describe('settings and thumbs', () => {
  it('reads and writes training settings from one place', () => {
    const p = profile({ sessionMinutes: 45, trainingDays: [0, 2, 4] });
    expect(readSettings(p).sessionMinutes).toBe(45);
    const next = writeSettings(p, { sessionMinutes: 30, trainingDays: [0, 3] });
    expect(next.sessionMinutes).toBe(30);
    expect(next.daysPerWeek).toBe(2);
    expect(settingsSignature(p)).not.toBe(settingsSignature(next));
    expect(p.sessionMinutes).toBe(45);
  });
  it('commits a sideways swipe only after a generous threshold', () => {
    expect(swipeCommit(40)).toBeNull();
    expect(swipeCommit(56)).toBe('replace');
    expect(swipeCommit(-56)).toBe('delete');
  });
  it('keeps log, rest and set controls at least 56px', () => {
    const css = readFileSync(new URL('./index.css', import.meta.url), 'utf8');
    expect(css).toContain('.snum { width: 56px; height: 56px;');
    expect(css).toContain('.restbar button { min-width: 56px; min-height: 56px;');
    expect(css).toContain('.logset { min-height: 64px;');
    expect(css).toContain('.round { width: 56px; height: 56px;');
  });
});
