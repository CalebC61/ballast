import type { ClockCfg } from './types';

export const fmtClock = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

/** Elapsed seconds from timestamps. Pausing freezes it. A gap with the screen locked does not add drift. */
export function elapsedSeconds(startAt: number, now: number, pausedAt: number | null, pausedAcc: number): number {
  return Math.max(0, ((pausedAt ?? now) - startAt - pausedAcc) / 1000);
}

/** Wall-clock moment the block ends. Count-up and steady clocks have no cap. */
export function capTimestamp(startAt: number, pausedAcc: number, c: ClockCfg): number | null {
  if (c.mode === 'countup' || c.mode === 'steady') return null;
  const ready = c.ready ?? 0;
  const body = c.mode === 'tabata' || c.mode === 'interval' ? (c.rounds ?? 8) * ((c.work ?? 20) + (c.rest ?? 10)) : c.minutes * 60;
  return startAt + pausedAcc + (ready + body) * 1000;
}

/** Score line stored with the log. For Time is a clock, AMRAP is rounds plus extra reps, EMOM is done and missed. */
export function metconScore(c: ClockCfg, elapsed: number, rounds: number, extra = 0): string | null {
  const ready = c.ready ?? 0;
  const t = Math.max(0, elapsed - ready);
  if (c.mode === 'fortime') {
    const cap = c.minutes * 60;
    const roundsBit = rounds > 0 ? ` · ${rounds} rounds` : '';
    const repsBit = extra > 0 ? ` + ${extra} reps` : '';
    if (t >= cap - 0.05) return `Cap ${fmtClock(cap)}${roundsBit}${repsBit}`;
    return rounds > 0 ? `${fmtClock(t)}${roundsBit}` : fmtClock(t);
  }
  if (c.mode === 'amrap') {
    const partial = extra > 0 ? ` + ${extra}` : '';
    return `${rounds} round${rounds === 1 ? '' : 's'}${partial}`;
  }
  if (c.mode === 'emom') {
    const w = c.window ?? 60;
    const n = Math.max(1, Math.round((c.minutes * 60) / w));
    const done = Math.min(n, Math.floor(t / w));
    if (t + 0.05 < n * w) return done > 0 ? `${done}/${n} · unfinished` : 'Unfinished';
    const missed = n - done;
    return missed > 0 ? `${done}/${n} · ${missed} missed` : `${done}/${n}`;
  }
  return null;
}
/** Countdown display: the second you are in, so 2.2s left still reads 0:03. An exact minute stays exact. */
export const fmtDown = (s: number) => fmtClock(s <= 0 ? 0 : Math.ceil(s - 1e-6));

export interface ClockView {
  big: string;
  sub: string;
  /** Short phase name: GET READY, WORK, REST, AMRAP, FOR TIME, ROUND n of N. */
  phaseLabel: string;
  phase: string;
  done: boolean;
  resting: boolean;
  total: number;
  /** Small line under the big clock: overall remaining or elapsed. */
  overall: string;
  /** The exercise that belongs to this minute, when the block has a list. */
  exercise: string;
  /** tick-3 / tick-2 / tick-1 on the warning, go at a new interval, done at the cap. Empty otherwise. */
  cue: string;
  round: number;
  roundCount: number;
}

function view(p: ClockView): ClockView { return p; }

/** Pure: what the timer shows for a config after `elapsed` seconds of wall time. */
export function clockView(c: ClockCfg, elapsed: number, rounds = 0): ClockView {
  const ready = c.ready ?? 0;
  const block = c.mode === 'tabata' || c.mode === 'interval' ? (c.rounds ?? 8) * ((c.work ?? 20) + (c.rest ?? 10)) : c.minutes * 60;
  if (ready > 0 && elapsed < ready) {
    const left = ready - elapsed;
    const sec = Math.ceil(left);
    return view({
      big: fmtDown(left), sub: 'GET READY', phaseLabel: 'GET READY', phase: `ready-${sec}`,
      done: false, resting: false, total: block, overall: `Starts in ${sec}s`, exercise: '',
      cue: sec <= 3 ? `tick-${sec}` : '', round: 0, roundCount: c.rounds ?? 0,
    });
  }
  const t = Math.max(0, elapsed - ready);
  const total = block;
  const done = c.mode !== 'countup' && c.mode !== 'steady' && t >= total;
  const overallLeft = `Overall ${fmtClock(Math.max(0, total - t))} left`;
  const names = c.names ?? [];

  if (c.mode === 'amrap') return view({
    big: fmtDown(total - t), sub: `AMRAP · ${rounds} round${rounds === 1 ? '' : 's'} done`, phaseLabel: 'AMRAP',
    phase: done ? 'done' : 'work', done, resting: false, total, overall: `${rounds} round${rounds === 1 ? '' : 's'}`, exercise: '',
    cue: done ? 'done' : '', round: rounds, roundCount: 0,
  });
  if (c.mode === 'fortime') return view({
    big: fmtClock(t), sub: `For time · cap ${fmtClock(total)}`, phaseLabel: rounds > 0 ? `ROUND ${rounds}` : 'FOR TIME',
    phase: done ? 'done' : 'work', done, resting: false, total, overall: `Cap ${fmtClock(total)}`, exercise: '',
    cue: done ? 'done' : '', round: rounds, roundCount: 0,
  });
  if (c.mode === 'countup' || c.mode === 'steady') return view({
    big: fmtClock(t), sub: `Target about ${c.minutes} min`, phaseLabel: 'ELAPSED',
    phase: 'work', done: false, resting: false, total, overall: `About ${c.minutes} min`, exercise: '',
    cue: '', round: rounds, roundCount: 0,
  });
  if (c.mode === 'rest') return view({
    big: fmtDown(total - t), sub: done ? 'Rest over · go' : 'Rest', phaseLabel: done ? 'GO' : 'REST',
    phase: done ? 'done' : 'rest', done, resting: !done, total, overall: 'Between sets', exercise: '',
    cue: done ? 'done' : '', round: 0, roundCount: 0,
  });
  if (c.mode === 'emom') {
    const w = c.window ?? 60;
    const n = Math.max(1, Math.round(total / w));
    const i = Math.min(Math.floor(t / w), n - 1);
    const into = t % w;
    const left = done ? 0 : w - into;
    const sec = Math.ceil(left);
    const atStart = t > 0 && into < 1;
    return view({
      big: fmtDown(left), sub: `${w === 60 ? 'Minute' : 'Window'} ${Math.min(i + 1, n)} of ${n}`,
      phaseLabel: `ROUND ${Math.min(i + 1, n)} of ${n}`,
      phase: done ? 'done' : `m${i}-${sec <= 3 ? sec : 'run'}`,
      done, resting: false, total, overall: overallLeft,
      exercise: names.length ? names[i % names.length] : '',
      cue: done ? 'done' : sec <= 3 && sec >= 1 ? `tick-${sec}` : atStart ? 'go' : '',
      round: Math.min(i + 1, n), roundCount: n,
    });
  }
  const w = c.work ?? 20, r = c.rest ?? 10, per = w + r, R = c.rounds ?? 8;
  const i = Math.min(Math.floor(t / per), R - 1);
  const into = t % per;
  const work = !done && into < w;
  const left = work ? w - into : per - into;
  const sec = Math.ceil(left);
  return view({
    big: fmtDown(done ? 0 : left),
    sub: `${work ? 'WORK' : 'Rest'} · round ${Math.min(i + 1, R)} of ${R}`,
    phaseLabel: done ? 'DONE' : work ? 'WORK' : 'REST',
    phase: done ? 'done' : `${i}${work ? 'w' : 'r'}-${sec <= 3 ? sec : 'run'}`,
    done, resting: !work && !done, total, overall: `Round ${Math.min(i + 1, R)} of ${R}`,
    exercise: names.length ? names[i % names.length] : '',
    cue: done ? 'done' : sec <= 3 && sec >= 1 ? `tick-${sec}` : '',
    round: Math.min(i + 1, R), roundCount: R,
  });
}
