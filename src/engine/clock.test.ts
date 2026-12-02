import { describe, expect, it } from 'vitest';
import { clockFor } from './blocks';
import { capTimestamp, clockView, elapsedSeconds, metconScore } from './clock';

describe('timers follow the usual functional-fitness conventions', () => {
  it('For Time counts up toward an optional cap, and a logged round changes the phase', () => {
    const c = { mode: 'fortime' as const, minutes: 12 };
    expect(clockView(c, 61).big).toBe('1:01');
    expect(clockView(c, 61).phaseLabel).toBe('FOR TIME');
    expect(clockView(c, 61).overall).toBe('Cap 12:00');
    expect(clockView(c, 61, 2).phaseLabel).toBe('ROUND 2');
    expect(clockView(c, 12 * 60).done).toBe(true);
    expect(clockView(c, 12 * 60).cue).toBe('done');
  });

  it('AMRAP counts the block down and keeps the rounds you tapped', () => {
    const c = { mode: 'amrap' as const, minutes: 12 };
    const v = clockView(c, 60, 3);
    expect(v.big).toBe('11:00');
    expect(v.phaseLabel).toBe('AMRAP');
    expect(v.overall).toBe('3 rounds');
    expect(clockView(c, 12 * 60, 7).done).toBe(true);
  });

  it('EMOM resets every minute, names the round, and warns at 3-2-1', () => {
    const c = { mode: 'emom' as const, minutes: 10, window: 60, names: ['Squat', 'Push-up'] };
    const early = clockView(c, 10);
    expect(early.big).toBe('0:50');
    expect(early.phaseLabel).toBe('ROUND 1 of 10');
    expect(early.exercise).toBe('Squat');
    expect(early.overall).toBe('Overall 9:50 left');
    const warn = clockView(c, 57.2);
    expect(warn.cue).toBe('tick-3');
    expect(warn.big).toBe('0:03');
    const next = clockView(c, 60);
    expect(next.phaseLabel).toBe('ROUND 2 of 10');
    expect(next.exercise).toBe('Push-up');
    expect(next.big).toBe('1:00');
    expect(next.cue).toBe('go');
    expect(clockView(c, 65).sub).toBe('Minute 2 of 10');
  });

  it('E2MOM uses a two-minute window and the same warning', () => {
    const c = { mode: 'emom' as const, minutes: 10, window: 120 };
    const v = clockView(c, 117);
    expect(v.phaseLabel).toBe('ROUND 1 of 5');
    expect(v.big).toBe('0:03');
    expect(v.cue).toBe('tick-3');
    expect(clockView(c, 120).phaseLabel).toBe('ROUND 2 of 5');
    expect(clockView(c, 120).sub).toBe('Window 2 of 5');
  });

  it('Tabata alternates a work countdown and a rest countdown', () => {
    const c = { mode: 'tabata' as const, minutes: 4, work: 20, rest: 10, rounds: 8 };
    const work = clockView(c, 5);
    expect(work.phaseLabel).toBe('WORK');
    expect(work.big).toBe('0:15');
    expect(work.round).toBe(1);
    const rest = clockView(c, 25);
    expect(rest.phaseLabel).toBe('REST');
    expect(rest.big).toBe('0:05');
    expect(rest.sub).toBe('Rest · round 1 of 8');
    expect(rest.resting).toBe(true);
    const next = clockView(c, 30);
    expect(next.phaseLabel).toBe('WORK');
    expect(next.round).toBe(2);
    expect(clockView(c, 8 * 30).done).toBe(true);
  });

  it('intervals use the same work and rest phases with the programmed lengths', () => {
    const c = { mode: 'interval' as const, minutes: 9, work: 30, rest: 60, rounds: 6 };
    expect(clockView(c, 10).phaseLabel).toBe('WORK');
    expect(clockView(c, 10).big).toBe('0:20');
    const rest = clockView(c, 40);
    expect(rest.phaseLabel).toBe('REST');
    expect(rest.big).toBe('0:50');
    expect(rest.round).toBe(1);
    expect(rest.roundCount).toBe(6);
    expect(clockView(c, 90).phaseLabel).toBe('WORK');
    expect(clockView(c, 90).round).toBe(2);
  });

  it('a rest clock counts down and says go when it hits zero', () => {
    const c = { mode: 'rest' as const, minutes: 1.5 };
    expect(clockView(c, 30).phaseLabel).toBe('REST');
    expect(clockView(c, 30).big).toBe('1:00');
    expect(clockView(c, 91).done).toBe(true);
    expect(clockView(c, 91).phaseLabel).toBe('GO');
  });

  it('a steady run counts elapsed time and never ends itself', () => {
    const c = { mode: 'steady' as const, minutes: 30 };
    expect(clockView(c, 125).big).toBe('2:05');
    expect(clockView(c, 125).phaseLabel).toBe('ELAPSED');
    expect(clockView(c, 4000).done).toBe(false);
  });

  it('the session clock keeps running when a block clock starts, and only an explicit pause freezes it', () => {
    const start = 1_700_000_000_000;
    const now = start + 200_000;
    const blockStart = start + 120_000;
    expect(elapsedSeconds(start, now, null, 0)).toBe(200);
    expect(elapsedSeconds(blockStart, now, null, 0)).toBe(80);
    const pauseAt = now;
    expect(elapsedSeconds(start, pauseAt + 40_000, pauseAt, 0)).toBe(200);
    expect(elapsedSeconds(start, pauseAt + 55_000, null, 40_000)).toBe(215);
  });

  it('a locked phone does not drift the clock, and pause freezes it', () => {
    const start = 1_700_000_000_000;
    expect(elapsedSeconds(start, start + 125_000, null, 0)).toBe(125);
    const pausedAt = start + 125_000;
    expect(elapsedSeconds(start, pausedAt + 80_000, pausedAt, 0)).toBe(125);
    const pausedAcc = 80_000;
    expect(elapsedSeconds(start, pausedAt + 80_000 + 10_000, null, pausedAcc)).toBe(135);
  });

  it('a for-time clock freezes on the cap, even if the screen wakes up later', () => {
    const cfg = { mode: 'fortime' as const, minutes: 12 };
    const start = 1_700_000_000_000;
    const end = capTimestamp(start, 0, cfg);
    expect(end).toBe(start + 12 * 60 * 1000);
    expect(elapsedSeconds(start, end! + 90_000, end, 0)).toBe(12 * 60);
    expect(capTimestamp(start, 0, { mode: 'steady', minutes: 30 })).toBeNull();
  });

  it('writes a score for For Time, AMRAP, and EMOM', () => {
    expect(metconScore({ mode: 'fortime', minutes: 12 }, 61, 2)).toBe('1:01 · 2 rounds');
    expect(metconScore({ mode: 'fortime', minutes: 12 }, 12 * 60, 4, 3)).toBe('Cap 12:00 · 4 rounds + 3 reps');
    expect(metconScore({ mode: 'amrap', minutes: 12 }, 100, 5, 2)).toBe('5 rounds + 2');
    expect(metconScore({ mode: 'emom', minutes: 10, window: 60 }, 0, 0)).toBe('Unfinished');
    expect(metconScore({ mode: 'emom', minutes: 10, window: 60 }, 8 * 60, 0)).toBe('8/10 · unfinished');
    expect(metconScore({ mode: 'emom', minutes: 10, window: 60 }, 10 * 60, 0)).toBe('10/10');
  });

  it('builds Tabata and interval clocks from the planned minutes', () => {
    expect(clockFor('tabata', 4)).toMatchObject({ work: 20, rest: 10, rounds: 8 });
    expect(clockFor('tabata', 8).rounds).toBe(16);
    expect(Math.abs(clockFor('tabata', 39).minutes - 39)).toBeLessThanOrEqual(1);
    expect(clockFor('intervals', 15).rounds).toBe(10);
    expect(clockFor('intervals', 15).work).toBe(30);
    expect(clockFor('intervals', 15).rest).toBe(60);
  });

  it('an optional get-ready countdown holds the block for ten seconds and ticks 3-2-1', () => {
    const c = { mode: 'amrap' as const, minutes: 10, ready: 10 };
    expect(clockView(c, 4).phaseLabel).toBe('GET READY');
    expect(clockView(c, 4).big).toBe('0:06');
    expect(clockView(c, 7.2).cue).toBe('tick-3');
    expect(clockView(c, 10).phaseLabel).toBe('AMRAP');
    expect(clockView(c, 10).big).toBe('10:00');
  });
});
