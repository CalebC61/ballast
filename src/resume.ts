import { findEx, firstWorkKey, setKey } from './plan';
import type { Today } from './today';

export interface LiveResume {
  openKey: string;
  setIndex: number;
  restRemainingSec: number;
  place: 'overview' | 'active' | 'logging';
}

/** Where a strength session is after a reload, a lock, or a killed tab. Rest is an absolute timestamp. */
export function resumeLive(today: Today, now: number): LiveResume {
  const openKey = today.openKey || firstWorkKey(today.session);
  const found = findEx(today.session, openKey);
  let setIndex = 0;
  if (found) {
    const pending = Array.from({ length: found.ex.sets }, (_, i) => !today.marks?.[setKey(found.block.id, found.ei, i)]?.logged);
    const next = pending.findIndex(Boolean);
    setIndex = next < 0 ? Math.max(0, found.ex.sets - 1) : next;
  }
  const restRemainingSec = today.restUntil && today.restUntil > now ? Math.ceil((today.restUntil - now) / 1000) : 0;
  const place = today.place === 'logging' || today.place === 'active' || today.place === 'overview'
    ? today.place
    : today.startedAt ? 'active' : 'overview';
  return { openKey, setIndex, restRemainingSec, place };
}
