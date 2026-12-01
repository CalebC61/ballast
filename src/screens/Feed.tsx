import { useState } from 'react';
import { useApp } from '../ctx';
import { formatDist } from '../plan';

export function Feed() {
  const { state, setState, profile, go } = useApp();
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const items = [...state.log].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

  return (
    <div>
      <div className="top"><h1>Feed</h1></div>
      <div className="coming">
        <b>Friends and groups</b>
        <p className="note">Coming soon. This feed is only your training, saved on this phone.</p>
        <div className="row">
          <button className="ghost disabled" disabled>Add a friend</button>
          <button className="ghost disabled" disabled>Join a group</button>
        </div>
      </div>
      {items.length === 0 && <div className="empty">Finish a workout and it will show up here.</div>}
      {items.map(l => {
        const title = l.title || l.session?.dayName || l.offplan?.type || 'Workout';
        const bits = [
          l.seconds ? `${Math.round(l.seconds / 60)} min` : l.offplan ? `${l.offplan.minutes} min` : '',
          l.distanceM ? formatDist(l.distanceM, profile.units) : '',
          l.kcal ? `${l.kcal} kcal` : '',
          l.volume ? `${l.volume.toLocaleString('en-US')} ${profile.units}` : '',
        ].filter(Boolean);
        return (
          <article key={l.id} className="card">
            <div className="between"><b>{title}</b><span className="small muted">{l.date}</span></div>
            <div className="meta">{bits.join(' · ') || 'Logged'}</div>
            {l.note && <p className="note">{l.note}</p>}
            {noteFor === l.id && (
              <div className="field">
                <input value={draft} placeholder="Note" onChange={e => setDraft(e.target.value)} />
                <button className="ghost" onClick={() => { setState(s => ({ ...s, log: s.log.map(x => x.id === l.id ? { ...x, note: draft } : x) })); setNoteFor(null); }}>Save note</button>
              </div>
            )}
            <div className="row">
              <button className={l.liked ? 'chip on' : 'chip'} onClick={() => setState(s => ({ ...s, log: s.log.map(x => x.id === l.id ? { ...x, liked: !x.liked } : x) }))}>{l.liked ? 'High five' : 'High five'}</button>
              <button className="chip" onClick={() => { setNoteFor(l.id); setDraft(l.note ?? ''); }}>Note</button>
              <button className="chip" onClick={() => go({ name: 'share', id: l.id })}>Share</button>
            </div>
          </article>
        );
      })}
    </div>
  );
}
