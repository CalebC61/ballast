import raw from './data/progress.json';
import type { Load } from './engine/types';

export const PROGRESS = raw as { note: string; maxExtraSets: number };

export interface ProgressIn {
  reps: number[];
  lo: number;
  hi: number;
  tempo: boolean;
  extraSets: number;
  rung: number;
  rungMax: number;
  anchor: boolean;
  heavier?: Load;
}

/** What to do after a topped-out session when a heavier owned load is missing or unsafe. */
export function progressWhenStrong(inp: ProgressIn, cfg: { maxExtraSets: number } = PROGRESS) {
  if (inp.heavier) {
    return { reps: inp.reps.map(() => inp.lo), tempo: false, extraSets: 0, rung: inp.rung, pendingRungUp: false, weight: inp.heavier.weight, step: 'load' as const };
  }
  if (!inp.tempo) {
    return { reps: [...inp.reps], tempo: true, extraSets: inp.extraSets, rung: inp.rung, pendingRungUp: false, step: 'tempo' as const };
  }
  if (inp.extraSets < cfg.maxExtraSets) {
    return { reps: [...inp.reps, inp.lo], tempo: true, extraSets: inp.extraSets + 1, rung: inp.rung, pendingRungUp: false, step: 'density' as const };
  }
  if (inp.anchor || inp.rung >= inp.rungMax) {
    return { reps: [...inp.reps], tempo: false, extraSets: inp.extraSets, rung: inp.rung, pendingRungUp: inp.rung < inp.rungMax, step: 'variation' as const };
  }
  return { reps: inp.reps.map(() => inp.lo), tempo: false, extraSets: 0, rung: inp.rung + 1, pendingRungUp: false, step: 'variation' as const };
}
