import type { AppState, Data, ItemResult, Profile, Session } from './types';
import { addDays, eli, exById, ownedEquipment } from './core';
import { classifyJump } from './loadstep';
import { progressWhenStrong } from '../progress';
import { getProgram, programPosition, weekStart } from './program';

/** Apply one finished session to the progression state (pure: returns new state). Appendix C rules. */
export function adapt(d: Data, p: Profile, st: AppState, s: Session, results: ItemResult[]): AppState {
  const next: AppState = JSON.parse(JSON.stringify(st));
  const [lo, hi] = getProgram(d, p).blocks.find(b => b.name === s.blockName)?.repRange ?? [8, 12];
  for (const res of results) {
    const item = s.items.find(i => i.exerciseId === res.exerciseId); if (!item) continue;
    const lad = d.ladders.find(l => l.id === item.ladder)!; const ex = exById(d, item.exerciseId)!;
    const cur = next.patterns[lad.id] ?? { rung: Math.max(0, lad.rungs.indexOf(ex.id)), reps: item.reps, missStreak: 0 };
    cur.rung = Math.max(0, lad.rungs.indexOf(ex.id)); cur.weight = item.load?.weight; cur.lastEli = item.eli;
    if (s.deload) { next.patterns[lad.id] = cur; continue; } // deloads excluded from progression math
    const rating = res.rating ?? 'right'; // unrated is neutral
    const target = item.reps; const logged = res.repsDone ?? [];
    const complete = target.length > 0 && logged.length >= target.length;
    const done = complete ? logged : logged;
    const missed = !complete || done.some((x, i) => x < (target[i] ?? 0));
    cur.missStreak = missed ? cur.missStreak + 1 : 0;
    if (res.pain) {
      cur.rung = Math.max(0, cur.rung - 1); cur.reps = target.map((_, i) => Math.max(lo, lo + 2 - i)); cur.missStreak = 0;
      next.paused[ex.id] = addDays(s.date, d.engine.painExcludeDays);
    } else if (!complete) {
      if (cur.missStreak >= 2) { cur.rung = Math.max(0, cur.rung - 1); cur.missStreak = 0; cur.reps = target.map(() => lo); }
    } else if (cur.missStreak >= 2) {
      cur.rung = Math.max(0, cur.rung - 1); cur.missStreak = 0; cur.reps = target.map(() => lo);
    } else if (rating === 'easy') {
      cur.tempo = false; cur.extraSets = 0;
      rungUp(cur);
    } else if (rating === 'right' && (done.every(x => x >= hi) || (done[done.length - 1] ?? 0) >= hi + 2)) {
      const owned = ex.usesBag ? ownedEquipment(p, ex.needsHandles).filter(l => l.weight > (item.load?.weight ?? 0) + 0.01) : [];
      const ranked = owned.map(l => ({ l, e: eli(ex, l.weight, p.bodyweight, l.handles, d.factors) })).sort((a, b) => a.l.weight - b.l.weight);
      const candidate = ranked[0];
      const jump = candidate && item.eli ? classifyJump(item.eli, candidate.e) : candidate ? 'ok' : 'block';
      const heavier = candidate && jump !== 'block' ? candidate.l : undefined;
      if (jump === 'big') cur.bigJump = true;
      const step = progressWhenStrong({
        reps: target, lo, hi, tempo: !!cur.tempo, extraSets: cur.extraSets ?? 0,
        rung: cur.rung, rungMax: lad.rungs.length - 1, anchor: !!item.anchor, heavier,
      });
      cur.reps = step.reps;
      cur.tempo = step.tempo;
      cur.extraSets = step.extraSets;
      cur.rung = step.rung;
      cur.pendingRungUp = step.pendingRungUp || undefined;
      if (step.weight != null && heavier) {
        cur.weight = step.weight;
        cur.lastEli = eli(ex, heavier.weight, p.bodyweight, heavier.handles, d.factors);
      }
    } else {
      // Hard or Right-below-top: rep ladder, one more rep on the lowest set (capped at top of range)
      const reps = [...target]; let iMin = 0; reps.forEach((x, i) => { if (x < reps[iMin]) iMin = i; });
      if (reps[iMin] < hi) reps[iMin]++; cur.reps = reps;
    }
    function rungUp(c: typeof cur) {
      if (c.rung < lad.rungs.length - 1) { c.rung++; c.reps = target.map(() => lo); }
    }
    next.patterns[lad.id] = cur;
    if (res.pain) next.patterns[lad.id] = cur;
  }
  return next;
}

/** Block boundary: apply pending anchor rung-ups. */
export function applyBlockBoundary(d: Data, p: Profile, st: AppState, date: string): AppState {
  const blockName = programPosition(getProgram(d, p), p, date).block.name;
  const next: AppState = JSON.parse(JSON.stringify(st));
  for (const [id, ps] of Object.entries(next.patterns)) {
    if (ps.blockName && ps.blockName !== blockName && ps.pendingRungUp) {
      const lad = d.ladders.find(l => l.id === id); if (lad && ps.rung < lad.rungs.length - 1) ps.rung++;
      ps.pendingRungUp = false; ps.reps = [];
    }
    ps.blockName = blockName;
  }
  return next;
}

/** Weekly adaptation: >half Hard => one set less next week; >half Easy => one set more. */
export function weeklyAdjust(st: AppState, date: string): AppState {
  const ws = weekStart(date); const prevWs = addDays(ws, -7);
  const res = st.log.filter(l => l.kind === 'session' && l.date >= prevWs && l.date < ws).flatMap(l => l.results ?? []);
  if (!res.length) return st;
  const hard = res.filter(r => (r.rating ?? 'hard') === 'hard').length, easy = res.filter(r => r.rating === 'easy').length;
  const adj = hard > res.length / 2 ? -1 : easy > res.length / 2 ? 1 : 0;
  return { ...st, weekSetAdj: adj, weekAdjFor: ws };
}
