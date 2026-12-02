import { DATA, adapt, applyBlockBoundary, weeklyAdjust, type AppState, type LogEntry, type Profile } from './engine';

/** How long the Undo action stays on a deleted workout. */
export const UNDO_MS = 5000;

/** What a planned day shows once a logged session is removed. */
export function dayTile(day: string, today: string, logged: boolean): 'done' | 'missed' | 'start' {
  if (logged) return 'done';
  return day < today ? 'missed' : 'start';
}

/** Append one logged session and fold it into progression. The log stays the only copy. */
export function recordLoggedWorkout(profile: Profile, state: AppState, entry: LogEntry): AppState {
  const base = entry.kind === 'session' && entry.session && entry.results?.length
    ? weeklyAdjust(applyBlockBoundary(DATA, profile, adapt(DATA, profile, state, entry.session, entry.results), entry.date), entry.date)
    : state;
  return { ...base, log: [...base.log, entry] };
}

/**
 * Remove one logged session and rebuild progression from the sessions that remain.
 * Feed, Progress, the week count, and last-used weights all read this state.
 */
export function deleteLoggedWorkout(profile: Profile, state: AppState, id: string): AppState {
  if (!state.log.some(entry => entry.id === id)) return state;
  const ordered = state.log.filter(entry => entry.id !== id).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  let next: AppState = { patterns: {}, paused: {}, weekSetAdj: 0, log: [], workouts: state.workouts, weightLog: state.weightLog };
  for (const entry of ordered) next = recordLoggedWorkout(profile, next, entry);
  return { ...next, workouts: state.workouts, weightLog: state.weightLog };
}
