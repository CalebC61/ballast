import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useApp } from '../ctx';
import { DATA, addDays, exById, type BlockExercise, type WorkoutBlock } from '../engine';
import { Glyph, IconBack, IconCheck, IconHeart } from '../icons';
import {
  defaultMark, findEx, firstWorkKey, historyFor, kcalFor, loadChoices, prescribe, recommendations, removeAt, replaceAt, setExerciseLoad, setKey, setSets, tally, weekday,
  type SetMark,
} from '../plan';
import { today as todayDate, type Today } from '../today';
import { useNow } from '../useNow';
import { Sheet } from '../ui';

function readMark(t: Today, ex: BlockExercise, blockId: string, ei: number, i: number): SetMark {
  const key = setKey(blockId, ei, i);
  if (t.marks?.[key]) return t.marks[key];
  const drop = t.drops?.[key] ? Math.round((ex.load?.weight ?? 0) / 2) : undefined;
  const base = defaultMark(ex, i, drop);
  if (t.checked?.[key]) return { ...base, logged: true };
  return base;
}

export function Active() {
  const { today, setToday, go, back, profile, route, toast, clock } = useApp();
  const now = useNow(!!today?.startedAt);
  const session = today?.session;
  if (!session || !today) return <div className="empty">Nothing is running. <button className="linkish" onClick={() => go({ name: 'train' })}>Train</button></div>;
  const elapsed = today.startedAt ? (now - today.startedAt) / 1000 : 0;
  const stats = tally(session, today.marks);
  const kcal = kcalFor(elapsed / 60, profile.bodyweight, profile.units, 'strength');
  const left = stats.planned - stats.logged;

  function open(block: WorkoutBlock, ei: number) {
    setToday(t => t ? { ...t, openKey: `${block.id}:${ei}` } : t);
    go({ name: 'logging' });
  }
  function onDelete(bi: number, ei: number, name: string) {
    const prev = session!;
    setToday(t => t ? { ...t, session: removeAt(t.session, bi, ei) } : t);
    toast({ text: `Removed ${name}`, undo: () => setToday(t => t ? { ...t, session: prev } : t) });
  }

  let lastKind = '';
  return (
    <div>
      <div className="top">
        <button className="back" aria-label="Back" onClick={back}><IconBack /></button>
        <h1>{weekday(todayDate())}</h1>
      </div>
      <div className="banner">
        <div className="stats">
          <div className="stat"><span>Duration</span><b className="neon">{fmt(elapsed)}</b></div>
          <div className="stat"><span>Energy</span><b>{kcal} kcal</b></div>
          <div className="stat"><span>Volume</span><b>{stats.volume.toLocaleString('en-US')} {profile.units}</b></div>
        </div>
        {clock.view && (
          <div className="clockstrip">
            <div><div className="small muted">{clock.label}</div><b>{clock.view.big}</b></div>
            <span className="grow" />
            {clock.running ? <button className="ghost" onClick={clock.pause}>Pause</button> : <button className="ghost" onClick={clock.resume}>{clock.view.done ? 'Done' : 'Resume'}</button>}
            {clock.cfg?.mode === 'amrap' && <button className="ghost" onClick={() => { clock.addRound(); setToday(t => t ? { ...t, rounds: (t.rounds ?? 0) + 1 } : t); }}>+1 round</button>}
            <button className="ghost" onClick={clock.clear}>Clear</button>
          </div>
        )}
      </div>
      <div className="exlist">
        {session.blocks.map((block, bi) => block.kind === 'cooldown' ? null : block.exercises.map((ex, ei) => {
          const head = block.kind !== lastKind ? (lastKind = block.kind, true) : false;
          const logged = Array.from({ length: ex.sets }, (_, i) => readMark(today, ex, block.id, ei, i).logged).filter(Boolean).length;
          const pat = exById(DATA, ex.exerciseId)?.pattern;
          return (
            <div key={`${block.id}-${ei}`}>
              {head && (
                <div className="between" style={{ marginTop: 12 }}>
                  <b>{block.kind === 'warmup' ? 'Warm-up' : block.kind === 'finisher' ? block.formatName : 'Lifting'}</b>
                  {block.kind === 'finisher' && <button className="chip" onClick={() => clock.start(block.clock, block.formatName)}>Start timer</button>}
                </div>
              )}
              <SwipeRow onOpen={() => open(block, ei)} onReplace={() => { setToday(t => t ? { ...t, openKey: `${block.id}:${ei}` } : t); go({ name: 'replace' }); }} onDelete={() => onDelete(bi, ei, ex.name)}>
                <Glyph pattern={pat} size={48} />
                <div className="mid">
                  <b>{ex.name}</b>
                  <div className="small muted">{logged}/{ex.sets} logged{ex.load ? ` · ${ex.load.weight} ${profile.units}` : ''}</div>
                  <div className="bar"><i style={{ width: `${ex.sets ? (100 * logged) / ex.sets : 0}%` }} /></div>
                </div>
              </SwipeRow>
            </div>
          );
        }))}
      </div>
      <div className="dock">
        <button className="primary" data-testid="finish-workout" onClick={() => go(left > 0 ? { name: 'active', warn: true } : { name: 'save' })}>Finish</button>
      </div>
      {route.name === 'active' && route.warn && (
        <>
          <button className="backdrop" aria-label="Close" onClick={() => go({ name: 'active' })} />
          <div className="modal" role="dialog">
            <h2>Unfinished sets</h2>
            <p className="note">{left} set{left === 1 ? '' : 's'} {left === 1 ? 'is' : 'are'} still empty. Unfinished sets will be discarded. Save the sets you logged?</p>
            <div className="actions">
              <button className="ghost" onClick={() => go({ name: 'active' })}>Cancel</button>
              <button className="primary" onClick={() => go({ name: 'save' })}>Finish</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function SwipeRow({ onOpen, onReplace, onDelete, children }: { onOpen: () => void; onReplace: () => void; onDelete: () => void; children: ReactNode }) {
  const [dx, setDx] = useState(0);
  const dxRef = useRef(0);
  const start = useRef<{ x: number; y: number; axis?: 'x' | 'y' } | null>(null);
  const moved = useRef(false);
  return (
    <div className="swipe">
      <div className="under"><span className="go">Replace</span><span className="no">Delete</span></div>
      <div className="face" style={{ transform: `translateX(${dx}px)` }}
        onPointerDown={e => { start.current = { x: e.clientX, y: e.clientY }; moved.current = false; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={e => {
          if (!start.current) return;
          const x = e.clientX - start.current.x;
          const y = e.clientY - start.current.y;
          if (!start.current.axis && (Math.abs(x) > 8 || Math.abs(y) > 8)) start.current.axis = Math.abs(x) > Math.abs(y) ? 'x' : 'y';
          if (start.current.axis !== 'x') return;
          moved.current = true;
          const next = Math.max(-120, Math.min(120, x));
          dxRef.current = next;
          setDx(next);
        }}
        onPointerUp={() => {
          const x = dxRef.current;
          if (x > 72) onReplace();
          else if (x < -72) onDelete();
          dxRef.current = 0;
          setDx(0);
          start.current = null;
        }}
        onClick={() => { if (!moved.current) onOpen(); }}>
        {children}
      </div>
    </div>
  );
}

export function Logging() {
  const { today, setToday, profile, setProfile, state, back, route } = useApp();
  const now = useNow(true);
  const session = today?.session;
  const [showWarm, setShowWarm] = useState(true);
  const [showHist, setShowHist] = useState(false);
  const [loadsOpen, setLoadsOpen] = useState(route.name === 'logging' && route.focus === 'loads');
  const key = today?.openKey || (session ? firstWorkKey(session) : '');
  const found = session ? findEx(session, key) : null;
  const ex = found?.ex;
  const block = found?.block;
  const restName = ex?.name;
  useEffect(() => {
    if (route.name !== 'logging' || route.focus !== 'rest' || !restName) return;
    setToday(t => {
      if (!t || (t.restUntil && t.restUntil > Date.now())) return t;
      return { ...t, restUntil: Date.now() + 90_000, restFor: restName };
    });
  }, [route, restName, setToday]);
  if (!today || !session || !found || !ex || !block) return <div className="empty">Pick an exercise from the workout.</div>;
  const { bi, ei } = found;
  const lib = ex ? exById(DATA, ex.exerciseId) : undefined;
  const hist = ex ? historyFor(state, ex.exerciseId) : [];
  const fav = !!profile.favorites?.includes(ex.exerciseId);
  const restLeft = today.restUntil ? Math.ceil((today.restUntil - now) / 1000) : 0;
  const resting = restLeft > 0;
  const marks = Array.from({ length: ex.sets }, (_, i) => readMark(today, ex, block.id, ei, i));
  const nextIdx = marks.findIndex(m => !m.logged);

  function write(i: number, patch: Partial<SetMark>) {
    const k = setKey(block!.id, ei, i);
    setToday(t => {
      if (!t || !ex) return t;
      const prev = readMark(t, ex, block!.id, ei, i);
      return { ...t, marks: { ...t.marks, [k]: { ...prev, ...patch } } };
    });
  }
  function logNext() {
    if (nextIdx < 0) { back(); return; }
    const k = setKey(block!.id, ei, nextIdx);
    const rest = block!.restSec ?? profile.restAccessory ?? 90;
    setToday(t => {
      if (!t || !ex) return t;
      const prev = readMark(t, ex, block!.id, ei, nextIdx);
      return { ...t, startedAt: t.startedAt ?? Date.now(), marks: { ...t.marks, [k]: { ...prev, logged: true } }, restUntil: Date.now() + rest * 1000, restFor: ex.name };
    });
  }
  function shiftRest(delta: number) {
    setToday(t => t?.restUntil ? { ...t, restUntil: t.restUntil + delta } : t);
  }

  const unit = ex.dose === 'distance' ? 'm' : ex.dose === 'time' ? 'sec' : (ex.load ? profile.units : `Added ${profile.units}`);
  return (
    <div>
      <div className="top">
        <button className="back" aria-label="Back" onClick={back}><IconBack /></button>
        <h1 style={{ fontSize: 22 }}>{ex.name}</h1>
        <span className="grow" />
        <button className="iconbtn" aria-label="Favorite" onClick={() => setProfile(p => ({ ...p, favorites: fav ? (p.favorites ?? []).filter(id => id !== ex.exerciseId) : [...(p.favorites ?? []), ex.exerciseId] }))}><IconHeart on={fav} /></button>
      </div>
      <div className="hero-media" style={{ height: 120, borderRadius: 18 }}><Glyph pattern={lib?.pattern} size={84} /></div>
      <div className="pills">
        <button onClick={() => document.getElementById('form')?.scrollIntoView({ behavior: 'smooth' })}>Form</button>
        <button onClick={() => setToday(t => t ? { ...t, restUntil: Date.now() + (block.restSec ?? 90) * 1000, restFor: ex.name } : t)}>Rest {fmt(block.restSec ?? 90)}</button>
        <button onClick={() => setLoadsOpen(true)}>Loads</button>
        <button onClick={() => setShowHist(v => !v)}>History</button>
      </div>
      {showHist && <div className="card hist">{hist.length === 0 && <div className="muted">No history yet.</div>}{hist.slice(0, 6).map(h => <div key={h.date}><span>{h.date}</span><span>{h.weight ? `${h.weight} ${profile.units}` : ''} {h.reps.join('-')} {h.rating ?? ''}</span></div>)}</div>}
      {ex.load && showWarm && block.kind === 'main' && (
        <div className="card">
          <div className="between"><b>Warm-up sets</b><button className="linkish" onClick={() => setShowWarm(false)}>Hide</button></div>
          <p className="small muted">Easy passes at a lighter load. They are not saved as working sets.</p>
          {[0.5, 0.75].map((p, i) => <div key={i} className="between"><span>Set {i + 1}</span><b>{Math.max(1, Math.round((ex.reps[0] ?? 8) * 0.6))} × {Math.round((ex.load?.weight ?? 0) * p)} {profile.units}</b></div>)}
        </div>
      )}
      {!showWarm && <button className="linkish" onClick={() => setShowWarm(true)}>Show warm-up sets</button>}
      <div className="h3">Working sets</div>
      <div className="stable">
        <div className="shead"><span>Set</span><span>{ex.dose === 'reps' ? 'Reps' : 'Work'}</span><span>{unit}</span></div>
        {marks.map((m, i) => {
          const k = setKey(block.id, ei, i);
          return (
            <div key={k} className={`srow ${m.logged ? 'done' : ''} ${today.drops?.[k] ? 'drop' : ''}`}>
              <button className="snum" aria-label={m.logged ? 'Logged' : `Set ${i + 1}`} onClick={() => write(i, { logged: !m.logged })}>{m.logged ? <IconCheck /> : i + 1}</button>
              <input inputMode="numeric" aria-label="Reps" value={m.reps} onChange={e => write(i, { reps: +e.target.value })} />
              <input inputMode="decimal" aria-label="Load" value={m.weight} onChange={e => write(i, { weight: +e.target.value })} />
            </div>
          );
        })}
        <button className="addset" onClick={() => setToday(t => t ? { ...t, session: setSets(t.session, bi, ei, ex.sets + 1) } : t)}>+ Add set</button>
      </div>
      <div className="field" style={{ marginTop: 14 }}>How did that feel?
        <div className="seg">
          {(['easy', 'right', 'hard'] as const).map(r => (
            <button key={r} className={today.results[ex.exerciseId]?.rating === r ? 'on' : ''} onClick={() => setToday(t => {
              if (!t) return t;
              const item = t.session.items.find(i => i.exerciseId === ex.exerciseId);
              const prev = t.results[ex.exerciseId] ?? { exerciseId: ex.exerciseId, ladder: item?.ladder ?? lib?.ladder ?? '', repsDone: [] };
              return { ...t, results: { ...t.results, [ex.exerciseId]: { ...prev, rating: r } } };
            })}>{r[0].toUpperCase() + r.slice(1)}</button>
          ))}
        </div>
      </div>
      <p id="form" className="note">{ex.cue}</p>
      {lib && <p className="small"><a className="neon" href={`https://www.youtube.com/results?search_query=${encodeURIComponent(lib.demoSearch)}`} target="_blank" rel="noreferrer">Find a demo</a></p>}
      <label className="field">Notes
        <textarea value={today.notes?.[ex.exerciseId] ?? ''} onChange={e => setToday(t => t ? { ...t, notes: { ...t.notes, [ex.exerciseId]: e.target.value } } : t)} placeholder="Anything to remember" />
      </label>
      <div className="dock">
        {resting ? (
          <div className="restbar">
            <button onClick={() => shiftRest(-15_000)}>-15s</button>
            <b>REST {fmt(restLeft)}</b>
            <button onClick={() => shiftRest(15_000)}>+15s</button>
            <button aria-label="Stop rest" onClick={() => setToday(t => t ? { ...t, restUntil: undefined } : t)}>■</button>
          </div>
        ) : (
          <>
            <button className="logset" data-testid="log-set" onClick={logNext}>{nextIdx < 0 ? 'Done' : 'Log set'}</button>
            <button className="round" aria-label="Log set" onClick={logNext}><IconCheck /></button>
          </>
        )}
      </div>
      {loadsOpen && (
        <Sheet title="Your loads" onClose={() => setLoadsOpen(false)}>
          <p className="note">Pick a sandbag or kettlebell you own. Ballast will not invent a weight you do not have.</p>
          <button className="item" onClick={() => { setToday(t => t ? { ...t, session: setExerciseLoad(DATA, profile, t.session, bi, ei, undefined) } : t); setLoadsOpen(false); }}>No added load</button>
          {loadChoices(profile, !!lib?.needsHandles).map(l => (
            <button key={l.key} className="item" onClick={() => {
              setToday(t => {
                if (!t) return t;
                const sessionNext = setExerciseLoad(DATA, profile, t.session, bi, ei, l.load);
                const marksNext = { ...t.marks };
                for (let i = 0; i < ex.sets; i++) {
                  const k = setKey(block.id, ei, i);
                  const prev = readMark(t, ex, block.id, ei, i);
                  if (!prev.logged) marksNext[k] = { ...prev, weight: l.weight };
                }
                return { ...t, session: sessionNext, marks: marksNext };
              });
              setLoadsOpen(false);
            }}>
              <b>{l.weight} {profile.units}</b>
              <span className="muted">{l.name}{l.kind === 'kb' ? ' · kettlebell' : ''}</span>
            </button>
          ))}
          {loadChoices(profile, !!lib?.needsHandles).length === 0 && <p className="note">No owned load fits this move. Add one in Profile.</p>}
        </Sheet>
      )}
    </div>
  );
}

export function Replace() {
  const { today, setToday, setState, profile, state, back, go } = useApp();
  const session = today?.session;
  const found = session ? findEx(session, today?.openKey || firstWorkKey(session)) : null;
  const current = found ? exById(DATA, found.ex.exerciseId) : undefined;
  const [same, setSame] = useState(true);
  const [equip, setEquip] = useState<'all' | 'bag' | 'body'>('all');
  const [easier, setEasier] = useState(false);
  const [q, setQ] = useState('');
  const [why, setWhy] = useState('');
  if (!session || !found || !current) return <div className="empty">Nothing to replace. <button className="linkish" onClick={() => go({ name: 'active' })}>Back</button></div>;
  const taken = session.blocks.flatMap(b => b.exercises.map(e => e.exerciseId));
  const list = recommendations(DATA, profile, state, todayDate(), current, { sameMuscle: same, equipment: equip, easier, q, skip: taken });
  const reasons = (DATA.engine as { swapReasons?: string[]; painExcludeDays: number }).swapReasons ?? [];
  return (
    <div>
      <div className="top">
        <button className="back" aria-label="Back" onClick={back}><IconBack /></button>
        <h1 style={{ fontSize: 22 }}>Replace {current.name}</h1>
      </div>
      <input className="search" placeholder="Search moves" value={q} onChange={e => setQ(e.target.value)} />
      <div className="chips">
        <button className={same ? 'on' : ''} onClick={() => setSame(v => !v)}>Muscle</button>
        <button className={equip === 'bag' ? 'on' : ''} onClick={() => setEquip(equip === 'bag' ? 'all' : 'bag')}>Sandbag</button>
        <button className={equip === 'body' ? 'on' : ''} onClick={() => setEquip(equip === 'body' ? 'all' : 'body')}>Bodyweight</button>
        <button className={easier ? 'on' : ''} onClick={() => setEasier(v => !v)}>Easier</button>
      </div>
      <div className="small muted">Recommended</div>
      {list.map(e => {
        const pr = prescribe(DATA, profile, state, e);
        return (
          <button key={e.id} className="item" onClick={() => {
            if (why === 'hurts') {
              const until = addDays(todayDate(), DATA.engine.painExcludeDays);
              setState(s => ({ ...s, paused: { ...s.paused, [current.id]: until } }));
            }
            setToday(t => {
              if (!t) return t;
              const marks = { ...t.marks };
              for (const k of Object.keys(marks)) if (k.startsWith(`${found.block.id}:${found.ei}:`)) delete marks[k];
              return { ...t, marks, session: replaceAt(DATA, profile, state, t.session, found.bi, found.ei, e) };
            });
            back();
          }}>
            <Glyph pattern={e.pattern} size={44} />
            <div className="mid"><b>{e.name}</b><div className="small muted">{e.pattern}{pr.load ? ` · ${pr.load.weight} ${profile.units}` : ''}</div></div>
          </button>
        );
      })}
      {list.length === 0 && <p className="empty">Nothing else fits your bags and filters.</p>}
      <div className="h3">Why swap?</div>
      <div className="chips">{reasons.map(r => <button key={r} className={why === r ? 'on' : ''} onClick={() => setWhy(why === r ? '' : r)}>{r}</button>)}</div>
    </div>
  );
}

function fmt(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}
