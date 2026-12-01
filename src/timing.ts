import raw from './data/timing.json';
import type { Session } from './engine';
import { fitSession, modelMinutes } from './engine/time';

export interface FormatTiming { defaultMinutes: number; workSec?: number; restSec?: number; roundSec?: number }
export interface TimingFile {
  note: string;
  durationOptions: number[];
  defaultMinutes: number;
  tolerance: number;
  warmupSec: number;
  cooldownSec: number;
  setupSec: number;
  transitionSec: number;
  secPerRep: number;
  restSec: number;
  distanceSetSec: number;
  timeSetSec: number;
  formats: Record<string, FormatTiming>;
}

export const TIMING = raw as TimingFile;

/** Minutes this session is expected to take. One model, shared with the fitter. */
export function estimateMinutes(session: Session) {
  return modelMinutes(session);
}

/** Duration changes apply only before Start. A started session is returned untouched. */
export function reshapeDuration(session: Session, minutes: number, startedAt?: number): Session {
  if (startedAt) return session;
  const target = minutes >= 20 && minutes <= 90 ? minutes : session.minutes;
  return fitToDuration(session, target);
}

/** Add or drop sets, rounds and moves until the estimate sits within the tolerance of `target` minutes. */
export function fitToDuration(session: Session, target: number): Session {
  return fitSession(session, target);
}
