import { describe, expect, it } from 'vitest';
import { migrateRun, migrateToday } from './migrate';
import { youtubeIntentUrl, youtubeWatchUrl } from './demo';
import { applyGpsFix, applyOverallEffort, countsAsTraining, demoQuery, demoUrl, emptySaveNeedsConfirm, restIsDue, runElapsed, STORAGE_FULL, writeState, writeStorage, type StorageLike } from './track';
import type { Session } from './engine';

class Mem implements StorageLike {
  data = new Map<string, string>();
  fail = false;
  setItem(key: string, value: string) { if (this.fail || value.length > 40) throw new Error('quota'); this.data.set(key, value); }
  removeItem(key: string) { this.data.delete(key); }
}

describe('gps', () => {
  const a = { lat: 33.45, lng: -112.07, accuracy: 8, t: 1_000 };
  const b = { lat: 33.4502, lng: -112.07, accuracy: 8, t: 11_000 };
  it('adds nothing while paused and keeps the new point as the anchor', () => {
    const step = applyGpsFix(a, b, true);
    expect(step.added).toBe(0);
    expect(step.note).toBe('paused');
    expect(step.anchor).toEqual({ lat: b.lat, lng: b.lng, t: b.t });
  });
  it('ignores a fix worse than 30 m and does not move the anchor', () => {
    const step = applyGpsFix(a, { ...b, accuracy: 45 }, false);
    expect(step.added).toBe(0);
    expect(step.anchor).toEqual(a);
  });
  it('caps a teleport instead of dropping the point', () => {
    const jump = { lat: 33.5, lng: -112.07, accuracy: 5, t: 2_000 };
    const step = applyGpsFix(a, jump, false);
    expect(step.note).toBe('capped jump');
    expect(step.added).toBeGreaterThan(0);
    expect(step.added).toBeLessThan(20);
    expect(step.anchor?.lat).toBe(jump.lat);
  });
});

describe('rest after backgrounding', () => {
  it('is due once the wall clock passes the end, even if the timer was not ticking', () => {
    expect(restIsDue(1_000, 1_500, 0)).toBe(true);
    expect(restIsDue(1_000, 1_500, 1_000)).toBe(false);
    expect(restIsDue(undefined, 1_500, 0)).toBe(false);
  });
});

describe('run persistence', () => {
  it('keeps a half-finished run and a workout that only has items', () => {
    const run = migrateRun({ kind: 'run', startedAt: 50, meters: 12 });
    expect(run?.kind).toBe('run');
    expect(runElapsed(run!, 5_050)).toBe(5);
    const session = { items: [{ exerciseId: 'bear_hug_squat', name: 'Bear Hug Squat', ladder: 'squat', slot: 'primary', sets: 3, reps: [8, 8, 8], dose: 'reps', reasons: [] }], date: '2026-12-01', dayName: 'Pull', programId: 'hybrid', blockName: 'Base', week: 1, deload: false, readiness: 'normal', minutes: 40, why: '', reasons: [] } as Session;
    const kept = migrateToday({ session, results: {}, extraExclude: [], readiness: 'normal', minutes: 40, startedAt: 9 });
    expect(kept?.startedAt).toBe(9);
    expect(kept?.session.blocks[0].exercises[0].name).toBe('Bear Hug Squat');
  });
  it('drops a draft with nothing left to do', () => {
    expect(migrateToday({ session: { items: [] }, results: {}, extraExclude: [], readiness: 'normal', minutes: 20 })).toBeNull();
  });
});

describe('storage and save', () => {
  it('reports storage full and retries without photos', () => {
    const mem = new Mem();
    expect(writeStorage(mem, 'k', 'tiny').ok).toBe(true);
    const big = writeState(mem, 'state', { log: [{ id: 'a', photo: 'x'.repeat(80) }] });
    expect(big.ok).toBe(true);
    expect(big.stripped).toBe(true);
    expect(big.message).toBe(STORAGE_FULL);
    expect(JSON.parse(mem.data.get('state')!).log[0].photo).toBeUndefined();
  });
  it('asks before saving a workout with no sets and fills a missing effort', () => {
    expect(emptySaveNeedsConfirm(0)).toBe(true);
    expect(emptySaveNeedsConfirm(2)).toBe(false);
    expect(countsAsTraining(0, 2, 0)).toBe(true);
    expect(countsAsTraining(0, 0, 0)).toBe(false);
    const rated = applyOverallEffort([{ exerciseId: 'a', ladder: 'squat', repsDone: [8], rating: 'easy' }, { exerciseId: 'b', ladder: 'pull', repsDone: [8] }], 'right');
    expect(rated.map(r => r.rating)).toEqual(['easy', 'right']);
  });
  it('builds a demo search from the implement and keeps a hand-picked video', () => {
    expect(demoQuery({ name: 'Sandbag Neutral-Grip Row', equipment: 'kettlebell-sandbag' })).toBe('kettlebell sandbag neutral-grip row exercise');
    expect(demoQuery({ name: 'Swing', equipment: 'kettlebell' })).toBe('kettlebell swing exercise');
    expect(demoQuery({ name: 'Sandbag Bear Hug Squat', equipment: 'sandbag' })).toBe('sandbag bear hug squat exercise');
    expect(demoQuery({ name: 'Bear Crawl', equipment: 'bodyweight', usesBag: false })).toBe('bear crawl exercise');
    expect(demoUrl({ name: 'Sandbag Bear Hug Squat', equipment: 'sandbag' })).toBe('https://www.youtube.com/results?search_query=' + encodeURIComponent('sandbag bear hug squat exercise'));
    expect(demoUrl({ name: 'Sandbag Bear Hug Squat', videoUrl: 'https://example.com/v' })).toBe('https://example.com/v');
    expect(youtubeWatchUrl('COk5Ytr6jDo')).toBe('https://www.youtube.com/watch?v=COk5Ytr6jDo');
    expect(youtubeIntentUrl('COk5Ytr6jDo')).toContain('package=com.google.android.youtube');
    expect(youtubeIntentUrl('COk5Ytr6jDo')).toContain(encodeURIComponent('https://www.youtube.com/watch?v=COk5Ytr6jDo'));
  });
});
