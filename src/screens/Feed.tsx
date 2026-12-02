import { useState } from 'react';
import { useApp } from '../ctx';
import { LogMenu } from '../LogMenu';
import { fmtDuration, formatDist, friendlyDate } from '../plan';

export function Feed() {
  const { state, setState, profile, go } = useApp();
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const items = [...state.log].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

  return (
    <div>
      <div className="top"><h1>Feed</h1></div>
      {items.length === 0 && <div className="empty" data-testid="feed-empty">Nothing here yet. Finish a workout and it shows up in your feed.</div>}
      {items.map(l => {
        const title = l.title || l.session?.dayName || l.offplan?.type || 'Workout';
        const bits = [
          fmtDuration(l.seconds, l.offplan?.minutes ?? l.session?.minutes),
          l.distanceM ? formatDist(l.distanceM, profile.units) : '',
          l.kcal ? `${l.kcal} kcal` : '',
          l.volume ? `${l.volume.toLocaleString('en-US')} ${profile.units}` : '',
          l.finisherScore ?? '',
        ].filter(Boolean);
        return (
          <article key={l.id} className="card">
            <div className="between">
              <button className="item" style={{ borderTop: 0, paddingTop: 0, flex: 1 }} onClick={() => go({ name: 'summary', id: l.id })}><b>{title}</b><span className="small muted">{friendlyDate(l.date)}</span></button>
              <LogMenu id={l.id} title={title} />
            </div>
            <div className="meta">{bits.join(' · ') || 'Logged'}</div>
            {l.note && <p className="note">{l.note}</p>}
            {noteFor === l.id && (
              <div className="field">
                <input value={draft} placeholder="Note" onChange={e => setDraft(e.target.value)} />
                <button className="ghost" onClick={() => { setState(s => ({ ...s, log: s.log.map(x => x.id === l.id ? { ...x, note: draft } : x) })); setNoteFor(null); }}>Save note</button>
              </div>
            )}
            <div className="row">
              <button className="chip" onClick={() => { setNoteFor(l.id); setDraft(l.note ?? ''); }}>Note</button>
              <button className="chip" onClick={() => go({ name: 'share', id: l.id })}>Share</button>
            </div>
          </article>
        );
      })}
    </div>
  );
}
