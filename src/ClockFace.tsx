import { fmtClock } from './engine';
import type { Clock } from './useClock';

/** One big clock. The phase name is the loud part. Everything else stays small. */
export function ClockFace({ clock, onRound, onExtra }: { clock: Clock; onRound?: () => void; onExtra?: () => void }) {
  const v = clock.view;
  if (!v) return null;
  const tone = v.phaseLabel === 'REST' ? 'rest' : v.phaseLabel === 'WORK' ? 'work' : v.phaseLabel === 'GET READY' ? 'ready' : '';
  const last = clock.splits.length ? clock.splits[clock.splits.length - 1] : null;
  return (
    <div className={`clockface ${tone}`} data-testid="clock" data-phase={v.phaseLabel}>
      <div className="phase">{v.phaseLabel}</div>
      {onRound ? (
        <button className="bigbtn" onClick={onRound} aria-label="Log a round">{v.big}</button>
      ) : (
        <div className="big">{v.big}</div>
      )}
      {v.exercise && <div className="exercise">{v.exercise}</div>}
      <div className="overall">{v.overall}{clock.rounds > 0 ? ` · ${clock.rounds} logged` : ''}{clock.extra > 0 ? ` · +${clock.extra} reps` : ''}{last !== null ? ` · last ${fmtClock(last)}` : ''}</div>
      <div className="faceacts">
        {clock.running ? <button className="ghost" onClick={clock.pause}>Pause</button> : <button className="ghost" onClick={clock.resume}>{v.done ? 'Done' : clock.startAt ? 'Resume' : 'Start'}</button>}
        {onRound && <button className="ghost" onClick={onRound}>+1 round</button>}
        {onExtra && <button className="ghost" onClick={onExtra}>+1 rep</button>}
        <button className="ghost" onClick={clock.clear}>Clear</button>
      </div>
    </div>
  );
}
