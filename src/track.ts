import type { ItemResult, Rating } from './engine';
import { haversine } from './plan';

export interface GpsFix { lat: number; lng: number; accuracy: number; t: number }
export interface GpsAnchor { lat: number; lng: number; t: number }

/** Ignore a fix worse than this. A jump faster than this is capped, not dropped. */
export const GPS_MAX_ACCURACY = 30;
export const GPS_MAX_SPEED = 8;

export function applyGpsFix(prev: GpsAnchor | null, fix: GpsFix, paused: boolean): { anchor: GpsAnchor | null; added: number; note: string } {
  if (!(fix.accuracy >= 0) || fix.accuracy > GPS_MAX_ACCURACY) return { anchor: prev, added: 0, note: 'poor accuracy' };
  const anchor: GpsAnchor = { lat: fix.lat, lng: fix.lng, t: fix.t };
  if (!prev) return { anchor, added: 0, note: 'first fix' };
  if (paused) return { anchor, added: 0, note: 'paused' };
  const meters = haversine(prev, fix);
  const dt = Math.max(0.001, (fix.t - prev.t) / 1000);
  if (meters < 4) return { anchor, added: 0, note: 'jitter' };
  if (meters / dt > GPS_MAX_SPEED) return { anchor, added: GPS_MAX_SPEED * dt, note: 'capped jump' };
  return { anchor, added: meters, note: 'ok' };
}

export function runElapsed(run: { startedAt: number; pausedAcc: number; pauseAt: number | null }, now: number) {
  return Math.max(0, ((run.pauseAt ?? now) - run.startedAt - run.pausedAcc) / 1000);
}

export function restIsDue(until: number | undefined, now: number, fired: number) {
  return typeof until === 'number' && now >= until && fired !== until;
}

export interface StorageLike {
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const STORAGE_FULL = 'Storage full. Export your data from Profile.';

export function writeStorage(storage: StorageLike, key: string, value: string | null): { ok: true } | { ok: false; message: string } {
  try {
    if (value == null) storage.removeItem(key);
    else storage.setItem(key, value);
    return { ok: true };
  } catch {
    return { ok: false, message: STORAGE_FULL };
  }
}

/** Drop photos and try once more. Returns what was actually stored. */
export function writeState(storage: StorageLike, key: string, value: unknown): { ok: boolean; stripped: boolean; message?: string } {
  const raw = JSON.stringify(value);
  const first = writeStorage(storage, key, raw);
  if (first.ok) return { ok: true, stripped: false };
  if (value && typeof value === 'object' && 'log' in value) {
    const log = (value as { log: { photo?: string }[] }).log;
    if (Array.isArray(log) && log.some(l => l.photo)) {
      const slim = { ...(value as object), log: log.map(l => ({ ...l, photo: undefined })) };
      const second = writeStorage(storage, key, JSON.stringify(slim));
      if (second.ok) return { ok: true, stripped: true, message: STORAGE_FULL };
    }
  }
  return { ok: false, stripped: false, message: STORAGE_FULL };
}

export function applyOverallEffort(results: ItemResult[], effort: Rating): ItemResult[] {
  return results.map(r => (r.rating ? r : { ...r, rating: effort }));
}

export function emptySaveNeedsConfirm(loggedSets: number) {
  return loggedSets <= 0;
}

/** A metcon with rounds or extra reps is training, even with no straight sets. */
export function countsAsTraining(loggedSets: number, rounds = 0, extra = 0) {
  return loggedSets > 0 || rounds > 0 || extra > 0;
}

/** '<implement> <move> exercise'. Bodyweight moves get no implement. Kettlebell sandbags keep both words. */
export function demoQuery(ex: { name: string; equipment?: string; usesBag?: boolean }) {
  const name = ex.name.replace(/^(sandbag|kettlebell sandbag|kettlebell)\s+/i, '').trim();
  const impl = ex.equipment === 'kettlebell-sandbag' ? 'kettlebell sandbag'
    : ex.equipment === 'kettlebell' ? 'kettlebell'
    : ex.equipment === 'bodyweight' || ex.usesBag === false ? ''
    : 'sandbag';
  return (impl ? `${impl} ${name} exercise` : `${name} exercise`).replace(/\s+/g, ' ').toLowerCase();
}

export function demoUrl(ex: { name: string; videoUrl?: string; equipment?: string; usesBag?: boolean }) {
  if (ex.videoUrl) return ex.videoUrl;
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(demoQuery(ex))}`;
}
