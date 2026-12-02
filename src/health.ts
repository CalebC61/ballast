import type { LogEntry, Units } from './engine';

/** Health Connect exercise types Ballast writes. */
export type ExerciseType = 'strength' | 'running' | 'hiking' | 'walking' | 'hiit' | 'bootcamp' | 'other';

export type WorkoutKind = 'strength' | 'run' | 'jog' | 'ruck' | 'walk' | 'hiit' | 'intervals' | 'hyrox' | 'conditioning' | 'other';

export interface WorkoutInput {
  title?: string;
  date: string;
  seconds?: number;
  minutes?: number;
  distanceM?: number;
  bodyweight?: number;
  units?: Units;
  kind?: WorkoutKind;
  startedAt?: string;
}

export interface ExerciseDraft {
  exerciseType: ExerciseType;
  title: string;
  start: string;
  end: string;
  distanceM?: number;
  kcal?: number;
}

export interface HealthIds {
  sessionId: string;
  distanceId?: string;
  caloriesId?: string;
  start?: string;
  end?: string;
}

export interface HealthRef {
  kind: 'session' | 'distance' | 'calories';
  id: string;
}

/** The native bridge. Tests pass a fake. The web app never calls it. */
export interface HealthPlugin {
  insert(draft: ExerciseDraft): Promise<HealthIds>;
  remove(records: HealthRef[]): Promise<void>;
}

const MET: Record<WorkoutKind, number> = {
  strength: 6,
  run: 9.8,
  jog: 7,
  ruck: 8,
  walk: 3.5,
  hiit: 10,
  intervals: 10,
  hyrox: 8,
  conditioning: 8,
  other: 6,
};

const TYPE: Record<WorkoutKind, ExerciseType> = {
  strength: 'strength',
  run: 'running',
  jog: 'running',
  ruck: 'hiking',
  walk: 'walking',
  hiit: 'hiit',
  intervals: 'hiit',
  hyrox: 'bootcamp',
  conditioning: 'bootcamp',
  other: 'other',
};

function kgOf(weight: number, units: Units) {
  return units === 'kg' ? weight : weight / 2.20462;
}

function durationSeconds(input: WorkoutInput) {
  if (input.seconds != null && input.seconds > 0) return Math.round(input.seconds);
  if (input.minutes != null && input.minutes > 0) return Math.round(input.minutes * 60);
  return 0;
}

/** Map one logged workout to the Health Connect session we would write. */
export function exerciseWrite(input: WorkoutInput): ExerciseDraft | null {
  const seconds = durationSeconds(input);
  if (seconds <= 0) return null;
  const kind = input.kind ?? 'strength';
  const exerciseType = TYPE[kind] ?? 'other';
  const startMs = input.startedAt ? Date.parse(input.startedAt) : new Date(`${input.date.slice(0, 10)}T12:00:00`).getTime();
  if (!Number.isFinite(startMs)) return null;
  const start = new Date(startMs).toISOString();
  const end = new Date(startMs + seconds * 1000).toISOString();
  const body = input.bodyweight ?? 0;
  const kcal = body > 0 ? Math.max(0, Math.round((MET[kind] ?? 6) * kgOf(body, input.units ?? 'kg') * (seconds / 3600))) : undefined;
  const distance = input.distanceM != null && input.distanceM > 0 && (exerciseType === 'running' || exerciseType === 'hiking' || exerciseType === 'walking')
    ? input.distanceM
    : undefined;
  return {
    exerciseType,
    title: input.title?.trim() || 'Workout',
    start,
    end,
    ...(distance != null ? { distanceM: distance } : {}),
    ...(kcal ? { kcal } : {}),
  };
}

export function kindFromLog(entry: LogEntry): WorkoutKind {
  const off = (entry.offplan?.type || '').toLowerCase();
  if (off === 'run') return 'run';
  if (off === 'jog') return 'jog';
  if (off === 'ruck') return 'ruck';
  if (off === 'walk') return 'walk';
  if (off === 'intervals' || off === 'hiit') return 'hiit';
  const cardio = entry.session?.cardio?.kind;
  if (cardio === 'run') return 'run';
  if (cardio === 'ruck') return 'ruck';
  if (cardio === 'walk') return 'walk';
  const code = entry.session?.code;
  if (code === 'E' || code === 'R') return 'run';
  if (code === 'L') return 'ruck';
  if (code === 'I') return 'hiit';
  if (code === 'H') return 'hyrox';
  if (code === 'C') return 'conditioning';
  if (code === 'S' || entry.session) return 'strength';
  return off ? 'other' : 'strength';
}

export function exerciseFromLog(entry: LogEntry, body: { bodyweight: number; units: Units }, startedAt?: string): ExerciseDraft | null {
  const seconds = entry.seconds ?? ((entry.offplan?.minutes ?? entry.session?.minutes ?? 0) * 60);
  return exerciseWrite({
    title: entry.title || entry.session?.dayName || entry.offplan?.type || 'Workout',
    date: entry.date,
    seconds,
    minutes: entry.offplan?.minutes ?? entry.session?.minutes,
    distanceM: entry.distanceM ?? entry.offplan?.distanceM ?? entry.session?.cardio?.meters,
    bodyweight: body.bodyweight,
    units: body.units,
    kind: kindFromLog(entry),
    startedAt,
  });
}

/** Record ids stored on one workout, in the order a delete should remove them. */
export function recordsOf(health: HealthIds | undefined): HealthRef[] {
  if (!health?.sessionId) return [];
  const records: HealthRef[] = [{ kind: 'session', id: health.sessionId }];
  if (health.distanceId) records.push({ kind: 'distance', id: health.distanceId });
  if (health.caloriesId) records.push({ kind: 'calories', id: health.caloriesId });
  return records;
}

/** Ask the plugin to delete the Health Connect rows for this workout and no others. */
export async function retract(plugin: HealthPlugin, health: HealthIds | undefined) {
  const records = recordsOf(health);
  if (!records.length) return;
  await plugin.remove(records);
}
