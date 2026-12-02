import { useMemo, useState } from 'react';
import { useApp } from '../ctx';
import { DATA, exById } from '../engine';
import { IconBack, IconHeart, IconSearch } from '../icons';
import { historyFor, sessionFromPicks } from '../plan';
import { ExerciseLine, MoveThumb } from '../move';
import { DemoThumbs } from '../demo';
import { ProgramCards } from './Profile';
import { regenerateRemaining } from '../week';
import { blankToday, today as todayDate } from '../today';
import { Sheet } from '../ui';

export function Library() {
  const { profile, setProfile, state, setToday, week, setWeek, go, route, toast } = useApp();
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
      {tab === 'programs' && <ProgramCards onUse={patch => {
        const next = { ...profile, ...patch };
        setProfile(next);
        if (week) setWeek(regenerateRemaining(week, DATA, next, state, todayDate()));
        toast({ text: 'Your plan was updated' });
      }} />}
      {tab === 'workouts' && (
        <>
          {(state.workouts ?? []).filter(w => !query || w.name.toLowerCase().includes(query)).map(w => (
            <button key={w.id} className="alt" onClick={() => {
              const session = sessionFromPicks(DATA, profile, state, todayDate(), w.exerciseIds, w.name);
              setToday(blankToday(session));
              go({ name: 'overview' });
            }}>
              <div><b>{w.name}</b><div className="small muted">{w.exerciseIds.length} exercises</div></div>
            </button>
          ))}
          {(state.workouts ?? []).length === 0 && <div className="empty">No saved workouts yet. <button className="linkish" onClick={() => go({ name: 'manual' })}>Build one</button></div>}
        </>
      )}
      {route.name === 'library' && route.sheet && (
        <Sheet title="New" onClose={() => go({ name: 'library' })}>
          <button className="item" onClick={() => go({ name: 'manual' })}><b>Workout</b><span className="small muted">Pick moves and save them</span></button>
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
      <ExerciseLine exerciseId={id} name={e.name} pattern={e.pattern} detail={`${e.pattern}${badge ? ` · ${badge}` : ''}${last?.weight ? ` · ${last.weight} ${profile.units}` : ''}`} onOpen={onOpen} />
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
      <div className="detailhero compact">
        <MoveThumb exerciseId={e.id} name={e.name} pattern={e.pattern} size={72} />
      </div>
      <DemoThumbs exercise={e} />
      <div className="pills">
        <button onClick={() => setPanel('form')}>Form</button>
        <button onClick={() => setPanel('history')}>History</button>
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
        setToday(blankToday(session));
        go({ name: 'overview' });
      }}>Add to a workout</button>
    </div>
  );
}

