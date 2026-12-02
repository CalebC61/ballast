import { exById } from './engine/core';
import { DATA } from './engine/data';
import type { Session, SessionItem } from './engine/types';

const FAMILY: Record<string, string> = {
  hpress: 'push', vpress: 'push', shoulder: 'push',
  pull: 'pull',
  squat: 'squat', lunge: 'lunge',
  hinge: 'hinge', carry: 'carry', core: 'core',
  locomotion: 'engine', power: 'engine', complex: 'engine',
};

/** A cardio day with no session still gets a short, accurate title. */
export function cardioTitle(type: string, programId = ''): string {
  if (type === 'ruck') return programId === 'ruckready' ? 'Ruck Day' : 'Ruck';
  if (type === 'run') return 'Run';
  if (type === 'jog') return 'Easy Run';
  if (type === 'intervals' || type === 'hiit') return 'Intervals';
  if (type === 'emom') return 'EMOM';
  if (type === 'amrap') return 'AMRAP';
  if (type === 'fortime') return 'For Time';
  if (type === 'tabata') return 'Tabata';
  if (type === 'racesim') return programId === 'hybrid' ? 'Hyrox Sim' : 'Race Sim';
  return type ? type[0].toUpperCase() + type.slice(1) : 'Workout';
}

export function dayHeading(day: { rest?: boolean; type: string; session?: { dayName?: string } | null }, programId = ''): string {
  if (day.rest) return 'Rest';
  if (day.session?.dayName) return day.session.dayName;
  return cardioTitle(day.type, programId);
}

function tally(session: Session) {
  const score: Record<string, number> = {};
  const items: { exerciseId: string; sets: number; anchor?: boolean; slot?: string }[] = session.items.length
    ? session.items
    : session.blocks.filter(block => block.kind === 'main' || block.kind === 'finisher').flatMap(block => block.exercises.map(ex => ({ exerciseId: ex.exerciseId, sets: ex.sets })));
  for (const item of items) {
    const family = FAMILY[exById(DATA, item.exerciseId)?.pattern ?? ''];
    if (!family) continue;
    const primary = (item as SessionItem).anchor || (item as SessionItem).slot === 'primary';
    score[family] = (score[family] ?? 0) + Math.max(1, item.sets) * (primary ? 2 : 1);
  }
  return score;
}

function formatOf(session: Session) {
  return session.blocks.find(block => block.kind === 'finisher')?.formatId
    || session.blocks.find(block => block.kind === 'main')?.formatId
    || '';
}

function conditioning(session: Session) {
  return session.kind === 'wod' || (!!session.code && session.code !== 'S');
}

function modalityVariants(session: Session, programId: string, format: string): string[] {
  if ((programId === 'hybrid' || session.programId === 'hybrid') && (format === 'racesim' || session.code === 'H')) return ['Hyrox Sim', 'Race Sim'];
  if (session.code === 'L' || format.startsWith('ruck') || session.cardio?.kind === 'ruck') return programId === 'ruckready' ? ['Ruck Day', 'Ruck'] : ['Ruck', 'Ruck Day'];
  if (programId === 'engine' || session.programId === 'engine') {
    if (format === 'intervals' || format === 'tabata' || session.code === 'I') return ['Intervals', 'Engine'];
    return ['Engine', 'Conditioning'];
  }
  const named: Record<string, string[]> = {
    emom: ['EMOM', 'Engine'],
    amrap: ['AMRAP', 'Conditioning'],
    fortime: ['For Time', 'Conditioning'],
    intervals: ['Intervals', 'Engine'],
    tabata: ['Tabata', 'Engine'],
    racesim: ['Hyrox Sim', 'Race Sim'],
    chipper: ['Chipper', 'Conditioning'],
  };
  return named[format] ?? ['Conditioning', 'Engine'];
}

function strengthVariants(score: Record<string, number>): string[] {
  const get = (key: string) => score[key] ?? 0;
  const total = Object.values(score).reduce((sum, n) => sum + n, 0) || 1;
  const share = (n: number) => n / total;
  const push = get('push');
  const pull = get('pull');
  const legs = get('squat') + get('lunge');
  const hinge = get('hinge');
  const carry = get('carry');
  const upper = push + pull;
  const lower = legs + hinge;
  if (share(hinge + carry) >= 0.5 && share(hinge) >= 0.2 && share(carry) >= 0.2 && share(upper) < 0.35) return ['Hinge & Carry', 'Posterior Chain'];
  if (share(legs) >= 0.45 && share(hinge) < 0.3 && share(upper) < 0.35) return get('squat') >= get('lunge') ? ['Legs', 'Lower Body'] : ['Lower Body', 'Legs'];
  if (share(hinge) >= 0.4 && share(legs) < 0.3 && share(upper) < 0.35) return ['Posterior Chain', 'Hinge'];
  if (share(push) >= 0.45 && share(pull) < 0.25 && share(lower) < 0.35) return ['Push', 'Press'];
  if (share(pull) >= 0.45 && share(push) < 0.25 && share(lower) < 0.35) return ['Pull', 'Rows'];
  if (share(upper) >= 0.5 && share(lower) < 0.3) return ['Upper Body', 'Push & Pull'];
  if (share(lower) >= 0.5 && share(upper) < 0.3) return ['Lower Body', 'Legs'];
  if (share(carry) >= 0.45) return ['Carry', 'Loaded Carry'];
  if (share(get('core')) >= 0.45) return ['Core', 'Midline'];
  return ['Full Body', 'Mixed Strength'];
}

/** Accurate titles for this session, most specific first. A seed picks among them. */
export function nameVariants(session: Session, programId = session.programId): string[] {
  const format = formatOf(session);
  if (conditioning(session)) return modalityVariants(session, programId, format);
  const score = tally(session);
  if (!Object.keys(score).length) return modalityVariants(session, programId, format);
  return strengthVariants(score);
}

/** One short title. A locked or renamed workout keeps the name it already has. */
export function workoutName(session: Session, seed = 0, programId?: string): string {
  if (session.nameLocked && session.dayName) return session.dayName;
  const variants = nameVariants(session, programId ?? session.programId);
  return variants[Math.abs(Math.trunc(seed)) % variants.length] ?? 'Workout';
}

type NamedDay = { rest?: boolean; type: string; date: string; session?: Session };

function choose(variants: string[], seed: number, used: Set<string>, previous?: string) {
  const list = variants.filter(name => name.length <= 18);
  const start = Math.abs(Math.trunc(seed)) % list.length;
  const ordered = list.map((_, index) => list[(start + index) % list.length]);
  return ordered.find(name => !used.has(name) && name !== previous)
    ?? ordered.find(name => !used.has(name))
    ?? ordered[0];
}

function withSuffix(base: string, used: Set<string>) {
  for (const letter of 'ABCDEFGH') {
    const name = `${base} ${letter}`;
    if (name.length <= 18 && !used.has(name)) return name;
  }
  return base;
}

/** Give every open session a content name, with no duplicates in the week. */
export function assignDayNames(days: NamedDay[], programId: string, seed = 0, onlyDate?: string, skip: Set<string> = new Set(), avoidPrevious = false) {
  const used = new Set<string>();
  for (const day of days) {
    if (day.rest) continue;
    if (!day.session) used.add(cardioTitle(day.type, programId));
    else if (day.session.nameLocked && day.session.dayName) used.add(day.session.dayName);
    else if (skip.has(day.date) && day.session.dayName) used.add(day.session.dayName);
  }
  for (const day of days) {
    if (day.rest || !day.session || day.session.nameLocked || skip.has(day.date)) continue;
    if (onlyDate && day.date !== onlyDate) {
      if (day.session.dayName) used.add(day.session.dayName);
      continue;
    }
    const previous = day.session.dayName;
    let name = choose(nameVariants(day.session, programId), seed + day.date.charCodeAt(day.date.length - 1), used, avoidPrevious ? previous : undefined);
    if (avoidPrevious && name === previous) name = withSuffix(name, used);
    if (used.has(name)) {
      const holder = days.find(other => other.session && other.session.dayName === name && other !== day);
      if (holder?.session && !holder.session.nameLocked && !/ [A-H]$/.test(name)) {
        const first = `${name} A`;
        if (!used.has(first) && first.length <= 18) {
          used.delete(name);
          holder.session.dayName = first;
          used.add(first);
          name = `${name} B`;
        }
      }
      if (used.has(name)) name = withSuffix(name.replace(/ [A-H]$/, ''), used);
    }
    day.session.dayName = name;
    used.add(name);
  }
}
