import { useEffect, useRef, useState } from 'react';
import { chime } from './chime';
import { capTimestamp, clockView, elapsedSeconds, type ClockCfg } from './engine';

export const TIMER_KEY = 'ballast.timer';

export interface ClockState {
  cfg: ClockCfg | null;
  label: string;
  startAt: number | null;
  pausedAt: number | null;
  pausedAcc: number;
  rounds: number;
  extra: number;
  splits: number[];
}

const EMPTY: ClockState = { cfg: null, label: '', startAt: null, pausedAt: null, pausedAcc: 0, rounds: 0, extra: 0, splits: [] };

function readSaved(): ClockState {
  try {
    if (typeof localStorage === 'undefined') return EMPTY;
    const raw = localStorage.getItem(TIMER_KEY);
    if (!raw) return EMPTY;
    const saved = JSON.parse(raw) as ClockState;
    if (!saved?.cfg?.mode) return EMPTY;
    return { ...EMPTY, ...saved, splits: saved.splits ?? [], extra: saved.extra ?? 0 };
  } catch { return EMPTY; }
}

/** Wall-clock based. The interval only refreshes the screen. Elapsed time comes from timestamps, so a locked phone does not drift. */
export function useClock(vibrate = true) {
  const [c, setC] = useState<ClockState>(readSaved);
  const [now, setNow] = useState(Date.now());
  const last = useRef('');
  const lastCue = useRef('');
  const wake = useRef<WakeLockSentinel | null>(null);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []);
  useEffect(() => {
    try {
      if (!c.cfg) localStorage.removeItem(TIMER_KEY);
      else localStorage.setItem(TIMER_KEY, JSON.stringify(c));
    } catch { /* the in-memory clock still runs */ }
  }, [c]);
  const running = c.startAt !== null && c.pausedAt === null;
  const elapsed = c.startAt === null ? 0 : elapsedSeconds(c.startAt, now, c.pausedAt, c.pausedAcc);
  const view = c.cfg ? clockView(c.cfg, elapsed, c.rounds) : null;
  useEffect(() => {
    if (!running || !view) return;
    if (view.phase !== last.current) {
      if (last.current && vibrate && navigator.vibrate) navigator.vibrate(view.done ? [300, 100, 300] : 80);
      last.current = view.phase;
    }
    if (view.cue && view.cue !== lastCue.current) {
      lastCue.current = view.cue;
      chime();
    } else if (!view.cue) lastCue.current = '';
    if (view.done) setC(x => {
      if (x.pausedAt || x.startAt == null || !x.cfg) return x;
      const end = capTimestamp(x.startAt, x.pausedAcc, x.cfg);
      return { ...x, pausedAt: end ?? Date.now() };
    });
  });
  const lock = async () => { try { wake.current = await navigator.wakeLock?.request('screen'); } catch { /* optional */ } };
  return {
    ...c, running, elapsed, view,
    start: (cfg: ClockCfg, label: string) => { last.current = ''; lastCue.current = ''; setC({ ...EMPTY, cfg, label, startAt: Date.now() }); lock(); },
    load: (cfg: ClockCfg, label: string) => { last.current = ''; lastCue.current = ''; setC({ ...EMPTY, cfg, label }); },
    pause: () => setC(x => x.startAt !== null && x.pausedAt === null ? { ...x, pausedAt: Date.now() } : x),
    resume: () => { setC(x => x.startAt === null ? { ...x, startAt: Date.now() } : x.pausedAt !== null ? { ...x, pausedAcc: x.pausedAcc + Date.now() - x.pausedAt, pausedAt: null } : x); lock(); },
    addRound: () => setC(x => {
      const at = x.startAt === null ? 0 : elapsedSeconds(x.startAt, Date.now(), x.pausedAt, x.pausedAcc);
      return { ...x, rounds: x.rounds + 1, splits: [...x.splits, at] };
    }),
    addExtra: () => setC(x => ({ ...x, extra: x.extra + 1 })),
    clear: () => setC(EMPTY),
  };
}
export type Clock = ReturnType<typeof useClock>;
