import type { Profile } from './types';

export function bodyLb(p: Pick<Profile, 'bodyweight' | 'units'>) {
  return p.units === 'kg' ? p.bodyweight * 2.20462 : p.bodyweight;
}

export function ruckCapLb(bwLb: number) {
  return bwLb / 3;
}

function roundStep(lb: number, units: Profile['units']) {
  if (units === 'kg') return Math.max(2, Math.round((lb / 2.20462) / 2) * 2) * 2.20462;
  return Math.max(5, Math.round(lb / 5) * 5);
}

/** Heaviest owned bag under the cap, or a pack weight when every bag is too heavy. */
export function ruckPrescription(p: Profile): { load: number; pack: boolean } {
  const bw = bodyLb(p);
  const cap = ruckCapLb(bw);
  const toLb = (w: number) => p.units === 'kg' ? w * 2.20462 : w;
  const bag = p.bags.filter(b => b.weight > 0 && toLb(b.weight) <= cap + 0.1).sort((a, b) => toLb(b.weight) - toLb(a.weight))[0];
  if (bag) return { load: bag.weight, pack: false };
  const plate = (p.ruckPlates ?? []).filter(k => k.weight > 0 && toLb(k.weight) <= cap + 0.1).sort((a, b) => toLb(b.weight) - toLb(a.weight))[0];
  if (plate) return { load: plate.weight, pack: true };
  const suggested = defaultRuckLoad(bw, p.experience, p.units);
  return { load: Math.round(p.units === 'kg' ? suggested / 2.20462 : suggested), pack: true };
}

/** Starting ruck load from bodyweight. Never above one third. */
export function defaultRuckLoad(bwLb: number, level: 1 | 2 | 3, units: Profile['units'] = 'lb') {
  const pct = level >= 3 ? 0.15 : 0.1;
  const raw = Math.min(ruckCapLb(bwLb), Math.max(units === 'kg' ? 2 * 2.20462 : 5, bwLb * pct));
  const stepped = roundStep(raw, units);
  return Math.min(ruckCapLb(bwLb), stepped);
}

export function minPerMile(minutes: number, miles: number) {
  if (miles <= 0) return 0;
  return minutes / miles;
}

export interface RuckStepIn {
  bwLb: number;
  units?: Profile['units'];
  loadLb: number;
  miles: number;
  goodWeeks: number;
  slowRucks: number;
  progress: 'distance' | 'load' | 'hold';
}

/** Distance moves before load. They never both rise in the same week. Two slow rucks hold the load down. */
export function stepRuck(i: RuckStepIn) {
  const units = i.units ?? 'lb';
  const step = units === 'kg' ? 2 * 2.20462 : 5;
  const cap = ruckCapLb(i.bwLb);
  let load = Math.min(cap, i.loadLb);
  let miles = i.miles;
  let loadChanged = false;
  let distanceChanged = false;
  if (i.slowRucks >= 2) load = Math.max(step, load - step);
  else if (i.progress === 'distance') { miles = Math.round((miles * 1.1) * 4) / 4; distanceChanged = true; }
  else if (i.progress === 'load' && i.goodWeeks >= 2) {
    const next = Math.min(cap, load + step);
    if (next > load + 0.1) { load = next; loadChanged = true; miles = Math.round(miles * 0.7 * 4) / 4; }
  }
  return { loadLb: Math.min(cap, load), miles, loadChanged, distanceChanged };
}

/** Weekly run minutes. Cut-back weeks drop to about 70%. Other weeks rise 10%, and never more than 30%. */
export function stepRunMinutes(prev: number, cutback: boolean, afterCutback = false) {
  if (cutback) return Math.max(10, Math.round(prev * 0.7));
  const cap = Math.round(prev * 1.3);
  const next = afterCutback ? Math.round(prev / 0.7) : Math.round(prev * 1.1);
  return Math.min(cap, next);
}

export function runCutback(weekIndex: number) {
  return weekIndex % 4 === 3;
}
