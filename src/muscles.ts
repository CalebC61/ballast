import type { Exercise } from './engine';

/** Groups the builder asks about. Every exercise resolves to at least one. */
export const MUSCLE_GROUPS: { id: string; label: string; zone: string }[] = [
  { id: 'chest', label: 'Chest', zone: 'shoulders' },
  { id: 'back', label: 'Back', zone: 'back' },
  { id: 'shoulders', label: 'Shoulders', zone: 'shoulders' },
  { id: 'arms', label: 'Arms', zone: 'arms' },
  { id: 'core', label: 'Core', zone: 'core' },
  { id: 'glutes', label: 'Glutes', zone: 'legs' },
  { id: 'quads', label: 'Quads', zone: 'legs' },
  { id: 'hamstrings', label: 'Hamstrings', zone: 'legs' },
  { id: 'full', label: 'Full body', zone: 'full' },
  { id: 'conditioning', label: 'Conditioning', zone: 'full' },
];

const BY_PATTERN: Record<string, string[]> = {
  squat: ['quads', 'glutes'],
  lunge: ['quads', 'glutes'],
  hinge: ['hamstrings', 'glutes'],
  pull: ['back', 'arms'],
  hpress: ['chest', 'shoulders', 'arms'],
  vpress: ['shoulders', 'arms'],
  shoulder: ['shoulders'],
  carry: ['core', 'arms'],
  core: ['core'],
  locomotion: ['conditioning'],
  power: ['full'],
  complex: ['full', 'conditioning'],
};

export function musclesFor(ex: Pick<Exercise, 'pattern' | 'muscles'>) {
  if (ex.muscles?.length) return ex.muscles;
  return BY_PATTERN[ex.pattern] ?? ['full'];
}

const RANK: Record<string, number> = { squat: 0, hinge: 1, lunge: 2, hpress: 3, vpress: 4, pull: 5, shoulder: 6, power: 7, carry: 8, complex: 9, core: 10, locomotion: 11 };

/** Compounds first, then accessories, then conditioning. Harder moves in a pattern come first. */
export function orderExercises<T extends Pick<Exercise, 'pattern' | 'level' | 'name'>>(list: T[]) {
  return [...list].sort((a, b) => (RANK[a.pattern] ?? 20) - (RANK[b.pattern] ?? 20) || b.level - a.level || a.name.localeCompare(b.name));
}

export function exercisesForGroups<T extends Pick<Exercise, 'pattern' | 'muscles' | 'name'>>(all: T[], groups: string[], q = '') {
  const want = new Set(groups);
  const query = q.trim().toLowerCase();
  return all.filter(ex => {
    if (!musclesFor(ex).some(m => want.has(m))) return false;
    return !query || ex.name.toLowerCase().includes(query);
  });
}
