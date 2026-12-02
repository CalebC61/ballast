import type { Goal, SessionCode } from './types';

export type TypeChip = 'emom' | 'amrap' | 'intervals' | 'fortime' | 'complex' | 'carries' | 'ladder' | 'run' | 'ruck' | 'racesim';

const CHIP: Record<TypeChip, string[]> = {
  emom: ['emom', 'e2mom', 'deathby'],
  amrap: ['amrap'],
  intervals: ['intervals', 'tabata'],
  fortime: ['fortime', 'chipper'],
  complex: ['complex'],
  carries: ['carries', 'carrymedley'],
  ladder: ['ladder', 'density'],
  run: ['run_walk', 'run_easy', 'run_intervals'],
  ruck: ['ruck_easy', 'ruck_long', 'ruck_intervals'],
  racesim: ['minisim', 'halfsim', 'fullsim'],
};

const LEVEL_MIN: Record<string, 1 | 2 | 3> = {
  emom: 1, e2mom: 2, deathby: 3, amrap: 1, fortime: 1, chipper: 2, ladder: 1, density: 2,
  complex: 2, carries: 1, carrymedley: 2, intervals: 1, tabata: 2, run_walk: 1, run_easy: 2,
  run_intervals: 1, ruck_easy: 1, ruck_long: 2, ruck_intervals: 3, minisim: 2, halfsim: 2, fullsim: 3,
};

const SLOT: Record<SessionCode, string[]> = {
  S: ['carries', 'carrymedley', 'emom', 'amrap', 'intervals', 'tabata', 'density'],
  C: ['emom', 'e2mom', 'amrap', 'fortime', 'chipper', 'ladder', 'density', 'intervals', 'tabata', 'complex', 'carrymedley', 'deathby', 'minisim'],
  I: ['run_intervals', 'intervals', 'ruck_intervals'],
  E: ['run_walk', 'run_easy', 'ruck_easy'],
  L: ['ruck_long', 'run_easy'],
  H: ['minisim', 'halfsim', 'fullsim'],
  R: ['run_walk'],
};

const BANNED_L1 = new Set(['chipper', 'deathby', 'tabata', 'fullsim']);

export function goalChips(goal: Goal): TypeChip[] {
  if (goal === 'strength') return ['ladder', 'complex', 'carries', 'emom'];
  if (goal === 'hybrid') return ['intervals', 'racesim', 'run', 'carries', 'amrap'];
  if (goal === 'ruck') return ['ruck', 'carries', 'intervals', 'emom'];
  return ['emom', 'amrap', 'complex', 'carries', 'intervals'];
}

function hash(s: string) {
  let h = 2166136261;
  for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export interface FormatPick {
  id: string;
  reason?: string;
  minutes: number;
  stations: number;
  workSec: number;
  restSec: number;
  rounds: number;
}

export function intervalPair(level: 1 | 2 | 3, seed = 0): { workSec: number; restSec: number } {
  if (level <= 1) return seed % 2 === 0 ? { workSec: 20, restSec: 40 } : { workSec: 20, restSec: 60 };
  if (level === 2) return { workSec: 30, restSec: 30 };
  return seed % 2 === 0 ? { workSec: 30, restSec: 30 } : { workSec: 15, restSec: 15 };
}

export function tabataPlan(level: 1 | 2 | 3) {
  const circuits = level >= 3 ? 2 : 1;
  return { roundsPerCircuit: 8, workSec: 20, restSec: 10, circuits, restBetweenSec: 120, banOverhead: true, banPatterns: ['shoulder'] as string[] };
}

function vary(id: string, level: 1 | 2 | 3, seed: number): Omit<FormatPick, 'id' | 'reason'> {
  const span = [0, 2, 4, 6][seed % 4];
  const minutes = id === 'tabata' ? 4 : id === 'emom' ? (level <= 1 ? 8 : 10) + (span % 6) : 10 + (span % 8);
  const pair = intervalPair(level, seed);
  return { minutes, stations: 1 + (seed % Math.min(3, level + 1)), workSec: pair.workSec, restSec: pair.restSec, rounds: id === 'tabata' ? 8 : 3 + (seed % 2) };
}

/** Pick a format for one controlled slot. Strict mode stays on the ticked types. */
export function selectFormat(o: { slot: SessionCode; level: 1 | 2 | 3; preferred: string[]; variety?: 'strict' | 'mix'; goal?: Goal; seed: string }): FormatPick {
  const level = o.level;
  const preferred = o.preferred.filter((c): c is TypeChip => c in CHIP);
  const chips = preferred.length ? preferred : goalChips(o.goal ?? 'general');
  const allowed = new Set(chips.flatMap(c => CHIP[c]));
  let pool = (SLOT[o.slot] ?? []).filter(id => (LEVEL_MIN[id] ?? 1) <= level && !(level <= 1 && BANNED_L1.has(id)));
  const weighted = pool.map(id => ({ id, w: allowed.has(id) ? 3 : o.variety === 'mix' ? 1 : 0 }));
  const any = weighted.some(x => x.w > 0);
  if (!any) {
    const only = chips.length === 1 ? chips[0] : undefined;
    if (only === 'run' && o.slot === 'C') return { id: 'run_intervals', reason: 'PREF_FALLBACK', ...vary('run_intervals', level, hash(o.seed)) };
    if (only === 'ruck' && o.slot === 'C') {
      const id = level >= 3 ? 'ruck_intervals' : 'ruck_easy';
      return { id, reason: 'PREF_FALLBACK', ...vary(id, level, hash(o.seed)) };
    }
    if (only === 'carries') return { id: level >= 2 ? 'carrymedley' : 'emom', reason: 'PREF_FALLBACK', ...vary('emom', level, hash(o.seed)) };
    const fallback = pool[0] ?? 'emom';
    return { id: fallback, reason: 'PREF_FALLBACK', ...vary(fallback, level, hash(o.seed)) };
  }
  pool = weighted.filter(x => x.w > 0).map(x => x.id);
  const id = pool[hash(o.seed) % pool.length];
  return { id, ...vary(id, level, hash(o.seed + id)) };
}
