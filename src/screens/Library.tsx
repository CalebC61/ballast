import { useMemo, useState } from 'react';
import { useApp } from '../ctx';
import { DATA, exById } from '../engine';
import { Glyph, IconBack, IconHeart, IconSearch } from '../icons';
import { historyFor, sessionFromPicks } from '../plan';
import { demoUrl } from '../track';
import { newId, today as todayDate } from '../today';
import { Sheet } from '../ui';

export function Library() {
  const { profile, setProfile, state, setToday, go, route } = useApp();
  const [tab, setTab] = useState<'exercises' | 'programs' | 'workouts'>('exercises');
  const [q, setQ] = useState('');
  const query = q.trim().toLowerCase();
  const exercises = useMemo(() => DATA.exercises.filter(e => !query || e.name.toLowerCase().includes(query) || e.pattern.includes(query)), [query]);
  const recentIds = useMemo(() => {
    const ids: string[] = [];
    for (const l of [...state.log].reverse()) for (const i of l.session?.items ?? []) if (!ids.includes(i.exerciseId)) ids.push(i.exerciseId);
    return ids.slice(0, 6);
  }, [state.log]);

  return (
    <div>
      <div className="top"><h1>Library</h1></div>
      <div className="row"><IconSearch /><input className="search" placeholder="Search" value={q} onChange={e => setQ(e.target.value)} /></div>
      <div className="chips">
        {(['exercises', 'programs', 'workouts'] as const).map(t => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>)}
      </div>
      {tab === 'exercises' && (
        <>
          {!!recentIds.length && <div className="small muted">Recent</div>}
          {recentIds.map(id => {
            const e = exById(DATA, id);
            if (!e || (query && !e.name.toLowerCase().includes(query))) return null;
            return <ExRow key={`r-${id}`} id={id} badge="Recent" onOpen={() => go({ name: 'exercise', id })} />;
          })}
          <div className="small muted" style={{ marginTop: 8 }}>{exercises.length} exercises</div>
          {exercises.slice(0, 40).map(e => <ExRow key={e.id} id={e.id} onOpen={() => go({ name: 'exercise', id: e.id })} />)}
          {exercises.length > 40 && <p className="small muted">Keep typing to narrow the list.</p>}
        </>
      )}
      {tab === 'programs' && DATA.programs.filter(p => !query || p.name.toLowerCase().includes(query)).map(p => (
        <button key={p.id} className="card" style={{ width: '100%', textAlign: 'left', border: 0, color: 'inherit' }} onClick={() => { setProfile(pr => ({ ...pr, programId: p.id })); }}>
          <div className="between"><b>{p.name}</b>{profile.programId === p.id && <span className="pill">Active</span>}</div>
          <div className="small muted">{p.weeks} weeks · {p.daysPerWeek} days · {p.blocks.map(b => b.name).join(' · ')}</div>
          <div className="note" style={{ marginTop: 6 }}>{p.dayTemplates.map(d => d.name).join(', ')}</div>
        </button>
      ))}
      {tab === 'workouts' && (
        <>
          {(state.workouts ?? []).filter(w => !query || w.name.toLowerCase().includes(query)).map(w => (
            <button key={w.id} className="alt" onClick={() => {
              const session = sessionFromPicks(DATA, profile, state, todayDate(), w.exerciseIds, w.name);
              setToday({ session, results: {}, extraExclude: [], readiness: 'normal', minutes: session.minutes, kind: 'full', marks: {} });
              go({ name: 'overview' });
            }}>
              <div><b>{w.name}</b><div className="small muted">{w.exerciseIds.length} exercises</div></div>
            </button>
          ))}
          {(state.workouts ?? []).length === 0 && <div className="empty">Save a workout as a favourite, or build one from scratch.</div>}
        </>
      )}
      <button className="fab" aria-label="New workout" onClick={() => go({ name: 'library', sheet: true })}>+</button>
      {route.name === 'library' && route.sheet && (
        <Sheet title="New" onClose={() => go({ name: 'library' })}>
          <button className="item" onClick={() => go({ name: 'manual' })}><b>Workout</b><span className="small muted">Pick moves and save them</span></button>
          <button className="item disabled" disabled><b>AI import</b><span className="small muted">Coming soon. Ballast stays on this phone.</span></button>
        </Sheet>
      )}
    </div>
  );
}

function ExRow({ id, onOpen, badge }: { id: string; onOpen: () => void; badge?: string }) {
  const e = exById(DATA, id);
  const { state, profile } = useApp();
  if (!e) return null;
  const last = historyFor(state, id)[0];
  return (
    <div className="librow">
      <button className="item" onClick={onOpen}>
        <Glyph pattern={e.pattern} size={44} />
        <div className="mid"><b>{e.name}</b><div className="small muted">{e.pattern}{badge ? ` · ${badge}` : ''}</div></div>
        {last?.weight ? <span className="score">{last.weight} {profile.units}</span> : <span className="muted">L{e.level}</span>}
      </button>
      <a className="demo" href={demoUrl(e)} target="_blank" rel="noreferrer">Watch demo</a>
    </div>
  );
}

export function ExerciseDetail() {
  const { route, profile, setProfile, state, setToday, go, back } = useApp();
  const [panel, setPanel] = useState<'form' | 'history'>('form');
  const id = route.name === 'exercise' ? route.id : undefined;
  const e = exById(DATA, id || DATA.exercises[0].id);
  if (!e) return <div className="empty">That exercise is not in the library.</div>;
  const fav = !!profile.favorites?.includes(e.id);
  const hist = historyFor(state, e.id);
  return (
    <div>
      <div className="top">
        <button className="back" aria-label="Back" onClick={back}><IconBack /></button>
        <h1 style={{ fontSize: 22 }}>{e.name}</h1>
        <span className="grow" />
        <button className="iconbtn" aria-label="Favorite" onClick={() => setProfile(p => ({ ...p, favorites: fav ? (p.favorites ?? []).filter(x => x !== e.id) : [...(p.favorites ?? []), e.id] }))}><IconHeart on={fav} /></button>
      </div>
      <div className="hero-media" style={{ borderRadius: 18, height: 160 }}><Glyph pattern={e.pattern} size={110} /></div>
      <div className="pills">
        <button onClick={() => setPanel('form')}>Form</button>
        <button onClick={() => setPanel('history')}>History</button>
        <a className="chip" style={{ textDecoration: 'none' }} href={demoUrl(e)} target="_blank" rel="noreferrer">Watch demo</a>
      </div>
      {panel === 'form' && (
        <div className="card">
          <p className="note">{e.cue}</p>
          <p className="small muted">{e.pattern} · level {e.level}{e.usesBag ? ' · sandbag' : ' · no bag'}{e.ballistic ? ' · ballistic' : ''}{e.overhead ? ' · overhead' : ''}</p>
        </div>
      )}
      {panel === 'history' && (
        <div className="card hist">
          {hist.length === 0 && <div className="muted">No sessions with this move yet.</div>}
          {hist.map(h => (
            <div key={h.date + (h.reps.join('-'))}>
              <span>{h.date}</span>
              <span>{h.weight ? `${h.weight} ${profile.units}` : '—'} · {h.reps.join('-') || '—'} {h.rating ?? ''}</span>
            </div>
          ))}
        </div>
      )}
      <button className="primary" onClick={() => {
        const session = sessionFromPicks(DATA, profile, state, todayDate(), [e.id], e.name);
        setToday({ session, results: {}, extraExclude: [], readiness: 'normal', minutes: session.minutes, kind: 'full', marks: {} });
        go({ name: 'overview' });
      }}>Add to a workout</button>
    </div>
  );
}

export function Manual() {
  const { profile, state, setState, setToday, go } = useApp();
  const [q, setQ] = useState('');
  const [name, setName] = useState('Custom');
  const [ids, setIds] = useState<string[]>([]);
  const picks = DATA.exercises.filter(e => !q.trim() || e.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 30);
  function start(save: boolean) {
    if (!ids.length) return;
    if (save) setState(s => ({ ...s, workouts: [...(s.workouts ?? []), { id: newId(), name: name.trim() || 'Custom', exerciseIds: ids, created: todayDate() }] }));
    const session = sessionFromPicks(DATA, profile, state, todayDate(), ids, name.trim() || 'Custom');
    setToday({ session, results: {}, extraExclude: [], readiness: 'normal', minutes: session.minutes, kind: 'full', marks: {} });
    go({ name: 'overview' });
  }
  return (
    <div>
      <div className="top">
        <button className="back" aria-label="Back" onClick={() => go({ name: 'train' })}><IconBack /></button>
        <h1>Manual</h1>
      </div>
      <div className="field">Workout name<input value={name} onChange={e => setName(e.target.value)} /></div>
      <div className="chips">{ids.map(id => <button key={id} onClick={() => setIds(ids.filter(x => x !== id))}>{exById(DATA, id)?.name} ✕</button>)}</div>
      <input className="search" placeholder="Add a move" value={q} onChange={e => setQ(e.target.value)} />
      {picks.map(e => (
        <button key={e.id} className="item" onClick={() => setIds(xs => xs.includes(e.id) ? xs : [...xs, e.id])}>
          <Glyph pattern={e.pattern} size={40} /><div><b>{e.name}</b><div className="small muted">{e.pattern}</div></div>
        </button>
      ))}
      <div className="dock">
        <button className="ghost" disabled={!ids.length} onClick={() => start(true)}>Save</button>
        <button className="primary" disabled={!ids.length} onClick={() => start(false)}>Start</button>
      </div>
    </div>
  );
}
