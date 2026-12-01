import { migrateProfile, migrateRun, migrateState, migrateToday, migrateWeek } from './migrate';
import { blankProfile, type ActiveRun, type Today } from './today';
import type { AppState, Profile } from './engine/types';
import type { WeekPlan } from './week';

export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;
export const AUTO_KEY = 'ballast.autobackup';
export const META_KEY = 'ballast.meta';

export interface Meta { lastBackupAt?: number; snoozeUntil?: number }
export interface BackupFile {
  version: 1;
  exportedAt: string;
  profile: Profile;
  state: AppState;
  today: Today | null;
  week: WeekPlan | null;
  run: ActiveRun | null;
}

export function shouldPromptBackup(lastAt: number | undefined, now: number, hasHistory: boolean) {
  if (!hasHistory) return false;
  if (lastAt == null) return true;
  return now - lastAt >= WEEK_MS;
}

export function parseBackup(raw: unknown): BackupFile | null {
  if (!raw || typeof raw !== 'object') return null;
  const j = raw as Partial<BackupFile>;
  if (!j.profile && !j.state) return null;
  const profile = j.profile ? migrateProfile(j.profile) : null;
  if (j.profile && !profile) return null;
  return {
    version: 1,
    exportedAt: typeof j.exportedAt === 'string' ? j.exportedAt : new Date().toISOString(),
    profile: profile ?? blankProfile(),
    state: migrateState(j.state),
    today: migrateToday(j.today),
    week: migrateWeek(j.week),
    run: migrateRun(j.run),
  };
}

export function buildBackup(profile: Profile, state: AppState, today: Today | null, week: WeekPlan | null, run: ActiveRun | null): BackupFile {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    profile,
    state: { ...state, log: state.log.map(l => ({ ...l, photo: undefined })) },
    today, week, run,
  };
}

/** The stamp the profile screen shows. A phone copy counts even before a manual export. */
export function backupStamp(meta: Meta, autoRaw: string | null): number | undefined {
  if (meta.lastBackupAt) return meta.lastBackupAt;
  try {
    const exported = JSON.parse(autoRaw || 'null')?.exportedAt;
    const t = typeof exported === 'string' ? Date.parse(exported) : NaN;
    return Number.isFinite(t) ? t : undefined;
  } catch {
    return undefined;
  }
}

export function readMeta(): Meta {
  try { return JSON.parse(localStorage.getItem(META_KEY) || '{}') as Meta; } catch { return {}; }
}

export function writeMeta(meta: Meta) {
  try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch { /* the export file is the copy that matters */ }
}
