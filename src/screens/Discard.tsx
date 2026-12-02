import { useEffect, useState } from 'react';
import { useApp } from '../ctx';
import { discardInProgress, discardWorkout } from '../preview';

/** Throw away an in-progress strength session or run. Nothing is written to history. */
export function Discard({ label = 'Discard' }: { label?: string }) {
  const { state, today, setToday, setRun, setWeek, go, clock } = useApp();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  function confirm() {
    const cleared = discardWorkout(state);
    const next = discardInProgress(today, null);
    if (next.week) setWeek(next.week);
    setToday(cleared.today);
    setRun(cleared.run);
    clock.clear();
    setOpen(false);
    go({ name: 'train' });
  }
  return (
    <>
      <button className="ghost" data-testid="discard-workout" onClick={() => setOpen(true)}>{label}</button>
      {open && (
        <>
          <button className="backdrop" aria-label="Close" onClick={() => setOpen(false)} />
          <div className="modal" role="dialog">
            <h2>Discard this workout?</h2>
            <p className="note">It will not be saved. Your history stays as it is.</p>
            <div className="actions">
              <button className="ghost" onClick={() => setOpen(false)}>Keep it</button>
              <button className="primary" data-testid="confirm-discard" onClick={confirm}>Discard</button>
            </div>
          </div>
        </>
      )}
    </>
  );
}
