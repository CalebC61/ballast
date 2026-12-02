import type { Profile } from './types';

/** L1 every 6th week, L2 every 5th, L3 every 4th. Week numbers start at 1. */
export function scheduledDeload(level: Profile['experience'], weekNumber: number) {
  const every = level <= 1 ? 6 : level === 2 ? 5 : 4;
  return weekNumber > 0 && weekNumber % every === 0;
}

export function needsAutoDeload(o: { hardWeeks: number; beatDays: number; anchorPain: boolean; anchorsMissing: number }) {
  return o.hardWeeks >= 2 || o.beatDays >= 2 || o.anchorPain || o.anchorsMissing >= 2;
}

/** Deload keeps about two thirds. Sets, conditioning, and run volume all land at or under 70%. */
export function deloadVolumes(sets: number, condMin: number, runMin: number) {
  const setCut = sets >= 5 ? 0.5 : 2 / 3;
  return {
    sets: Math.max(1, Math.round(sets * setCut)),
    condMin: Math.round(condMin * 0.65),
    runMin: Math.round(runMin * 0.7),
  };
}
