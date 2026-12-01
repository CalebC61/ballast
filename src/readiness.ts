import raw from './data/readiness.json';
import { DATA } from './engine/data';
import { exById, ownedEquipment } from './engine/core';
import type { Profile, Readiness, Session } from './engine/types';

export interface ReadyFactor { volume: number; intensity: number; dropBallistic: boolean }
export const READINESS = raw as { note: string; fresh: ReadyFactor; normal: ReadyFactor; beat: ReadyFactor };

export function scaledSets(sets: number, readiness: Readiness) {
  return Math.max(1, Math.round(sets * READINESS[readiness].volume));
}

export function intensityOf(readiness: Readiness) {
  return READINESS[readiness].intensity;
}

/** Scale an already-built session. Call this before Start. Pass the unscaled plan each time. */
export function scaleSession(session: Session, readiness: Readiness, profile?: Profile): Session {
  const cfg = READINESS[readiness];
  const s = structuredClone(session);
  const drop = new Set<string>();
  if (cfg.dropBallistic) {
    for (const it of s.items) if (exById(DATA, it.exerciseId)?.ballistic) drop.add(it.exerciseId);
    for (const b of s.blocks) for (const ex of b.exercises) if (exById(DATA, ex.exerciseId)?.ballistic) drop.add(ex.exerciseId);
  }
  s.items = s.items.filter(it => !drop.has(it.exerciseId));
  for (const b of s.blocks) {
    b.exercises = b.exercises.filter(ex => !drop.has(ex.exerciseId));
    if (b.kind === 'warmup' || b.kind === 'cooldown') continue;
    for (const ex of b.exercises) {
      const n = Math.max(1, Math.round(ex.sets * cfg.volume));
      const base = ex.reps[0] ?? 8;
      ex.sets = n;
      ex.reps = Array.from({ length: n }, (_, i) => ex.reps[i] ?? base);
      const lib = exById(DATA, ex.exerciseId);
      if (profile && ex.load && cfg.intensity < 1) {
        const lighter = ownedEquipment(profile, !!lib?.needsHandles).filter(l => l.weight < ex.load!.weight - 0.01);
        if (lighter.length) ex.load = lighter[lighter.length - 1];
      }
    }
    if (b.exercises.length) b.rounds = Math.max(1, ...b.exercises.map(e => e.sets));
  }
  s.blocks = s.blocks.filter(b => b.kind === 'warmup' || b.kind === 'cooldown' || b.exercises.length);
  for (const it of s.items) {
    const ex = s.blocks.flatMap(b => b.exercises).find(e => e.exerciseId === it.exerciseId);
    if (!ex) continue;
    it.sets = ex.sets;
    it.reps = [...ex.reps];
    it.load = ex.load;
  }
  s.readiness = readiness;
  if (readiness === 'beat' && !s.reasons.includes('BEAT_UP')) s.reasons.push('BEAT_UP');
  if (readiness === 'fresh' && !s.reasons.includes('FRESH')) s.reasons.push('FRESH');
  return s;
}
