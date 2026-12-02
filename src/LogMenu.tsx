import { useState } from 'react';
import { useApp } from './ctx';
import { IconDots } from './icons';
import { deleteLoggedWorkout } from './logbook';
import { ConfirmDialog, Sheet } from './ui';

/** The ⋯ menu on a logged session. Delete asks first, then offers Undo. */
export function LogMenu({ id, title, onDeleted }: { id: string; title: string; onDeleted?: () => void }) {
  const { profile, state, setState, toast } = useApp();
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState(false);
  return (
    <>
      <button type="button" className="iconbtn" aria-label={`Workout options for ${title}`} data-testid={`log-menu-${id}`} onClick={event => { event.stopPropagation(); setOpen(true); }}>
        <IconDots />
      </button>
      {open && (
        <Sheet title={title} onClose={() => setOpen(false)}>
          <button type="button" className="item danger" data-testid="delete-workout" onClick={() => { setOpen(false); setAsk(true); }}>Delete workout</button>
        </Sheet>
      )}
      {ask && (
        <ConfirmDialog
          danger
          title="Delete this workout?"
          body="This removes it from your feed, your progress, and the totals that come from it."
          confirmLabel="Delete"
          onCancel={() => setAsk(false)}
          onConfirm={() => {
            const previous = state;
            setState(deleteLoggedWorkout(profile, previous, id));
            setAsk(false);
            onDeleted?.();
            toast({ text: 'Workout deleted', undo: () => setState(previous) });
          }}
        />
      )}
    </>
  );
}
