import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useApp } from '../ctx';
import { ClockFace } from '../ClockFace';
import { Linked } from '../Linked';
import { DATA, addDays, elapsedSeconds, exById, fmtClock, fmtDown, metconScore, type BlockExercise, type WorkoutBlock } from '../engine';
import { IconBack, IconCheck, IconHeart } from '../icons';
import {
  beforeFinisher, defaultMark, doseLine, findEx, firstWorkKey, friendlyDate, historyFor, kcalFor, loadChoices, nextAfterLog, prescribe, recommendations, removeAt, removeSetAt, replaceAt, sessionParts, setBlockRest, setExerciseLoad, setExerciseWeight, setKey, setSetReps, setSets, showsSetChips, tally, warmLoad, weekday,
  type SetMark,
} from '../plan';
import { swipeCommit } from '../touch';
import { DemoThumbs, thumbUrl } from '../demo';
import { ExerciseLine, MoveThumb, moveClip } from '../move';
import { today as todayDate, type Today } from '../today';
import { useNow } from '../useNow';
import { Sheet } from '../ui';
import { resumeLive } from '../resume';
import { Discard } from './Discard';

function handoff(t: Today, blockId: string): Today {
  const parts = sessionParts(t.session).filter(p => p.kind !== 'cooldown');
  const at = parts.findIndex(p => p.blocks.some(b => b.block.id === blockId));
  const part = parts[at];
  const next = parts[at + 1];
  if (!part || !next) return t;
  const done = part.blocks.every(({ block }) => block.exercises.every((ex, ei) => {
    if (!showsSetChips(block)) return true;
    return Array.from({ length: ex.sets }, (_, i) => readMark(t, ex, block.id, ei, i).logged).every(Boolean);
  }));
  if (!done) return t;
  if (beforeFinisher(next.metcon) === 'ready') {
    const first = next.blocks[0]?.block;
    return { ...t, restHandoff: false, restUntil: undefined, restFor: undefined, holdClock: true, partAt: at + 1, openKey: first ? `${first.id}:0` : t.openKey };
  }
  const rest = part.blocks.map(b => b.block.restSec).find(n => n != null) ?? 90;
  return { ...t, restHandoff: true, restFor: next.title, restUntil: Date.now() + rest * 1000, partAt: at + 1, holdClock: false };
}

function readMark(t: Today, ex: BlockExercise, blockId: string, ei: number, i: number): SetMark {
  const key = setKey(blockId, ei, i);
  if (t.marks?.[key]) return t.marks[key];
  const drop = t.drops?.[key] ? Math.max(0, Math.round((ex.load?.weight ?? 0) * 0.8)) : undefined;
  const base = defaultMark(ex, i, drop);
  if (t.checked?.[key]) return { ...base, logged: true };
  return base;
}

export function Active() {
  const { today, setToday, go, back, profile, route, toast, clock } = useApp();
  const now = useNow(!!today?.startedAt);
  const session = today?.session;
  const parts = session ? sessionParts(session).filter(p => p.kind !== 'cooldown') : [];
  const [pi, setPi] = useState(() => today ? resumeLive(today, Date.now()).partIndex : 0);
  function goPart(n: number) {
    const next = Math.max(0, Math.min(Math.max(0, parts.length - 1), n));
    setPi(next);
    setToday(t => t && t.partAt !== next ? { ...t, partAt: next } : t);
  }
  const current = parts[Math.min(pi, Math.max(0, parts.length - 1))];
  const upcoming = parts[pi + 1];
  const startedTimer = useRef('');
  useEffect(() => {
    if (!current?.metcon || today?.sessionPauseAt || today?.holdClock) return;
    if (today?.restUntil && today.restUntil > Date.now()) return;
    const planned = current.blocks[0]?.block.clock;
    if (clock.startAt && clock.label === current.title && clock.cfg?.mode === planned?.mode) return;
    const names = current.blocks.flatMap(x => x.block.exercises.map(e => e.name));
    startedTimer.current = current.title;
    clock.start({ ...current.blocks[0].block.clock, ready: 10, names }, current.title);
  }, [current?.title, today?.sessionPauseAt, today?.restUntil, clock.startAt, clock.label]);
  useEffect(() => {
    if (today?.restUntil && today.restUntil <= Date.now()) {
      setToday(t => t?.restUntil && t.restUntil <= Date.now() ? { ...t, restUntil: undefined, restFor: undefined, restHandoff: false } : t);
    }
  }, [now, today?.restUntil, setToday]);
  useEffect(() => {
    if (!today || !current || current.kind === 'warmup' || !upcoming) return;
    if (today.restUntil && today.restUntil > Date.now()) return;
    if (current.metcon) {
      if (!today.holdClock && clock.view?.done && clock.label === current.title) goPart(Math.min(parts.length - 1, pi + 1));
      return;
    }
    const finished = current.blocks.every(({ block }) => block.exercises.every((ex, ei) => {
      if (!showsSetChips(block)) return true;
      return Array.from({ length: ex.sets }, (_, i) => readMark(today, ex, block.id, ei, i).logged).every(Boolean);
    }));
    if (finished && upcoming.metcon) {
      setToday(t => t ? { ...t, holdClock: true, partAt: pi + 1, restUntil: undefined, restHandoff: false, restFor: undefined } : t);
      goPart(pi + 1);
      return;
    }
    if (finished) goPart(Math.min(parts.length - 1, pi + 1));
  }, [today, current, upcoming, clock.view?.done, clock.label, parts.length]);
  if (!session || !today) return <div className="empty">Nothing is running. <button className="linkish" onClick={() => go({ name: 'train' })}>Train</button></div>;
  const elapsed = today.startedAt ? elapsedSeconds(today.startedAt, now, today.sessionPauseAt ?? null, today.sessionPausedAcc ?? 0) : 0;
  const sessionPaused = !!today.sessionPauseAt;
  const stats = tally(session, today.marks);
  const kcal = kcalFor(elapsed / 60, profile.bodyweight, profile.units, 'strength');
  const finisherBlock = session.blocks.find(b => b.kind === 'finisher');
  const finisherIdle = !!finisherBlock && !clock.startAt;
  const stillWarm = current?.kind === 'warmup';
  const left = (stats.planned - stats.logged) + (finisherIdle ? 1 : 0) + (stillWarm ? 1 : 0);

  function open(block: WorkoutBlock, ei: number) {
    const idx = parts.findIndex(p => p.blocks.some(b => b.block.id === block.id));
    const at = idx < 0 ? pi : idx;
    setPi(at);
    setToday(t => t ? { ...t, openKey: `${block.id}:${ei}`, partAt: at } : t);
    go({ name: 'logging' });
  }
  function onDelete(bi: number, ei: number, name: string) {
    const prev = session!;
    setToday(t => t ? { ...t, session: removeAt(t.session, bi, ei) } : t);
    toast({ text: `Removed ${name}`, undo: () => setToday(t => t ? { ...t, session: prev } : t) });
  }

  const resting = !!today.restUntil && today.restUntil > now;
  const tapRound = clock.cfg?.mode === 'fortime' || clock.cfg?.mode === 'amrap';
  function pauseSession() {
    if (!sessionPaused) setToday(t => t ? { ...t, sessionPauseAt: Date.now() } : t);
    if (clock.running) clock.pause();
  }
  function resumeSession() {
    setToday(t => {
      if (!t?.sessionPauseAt) return t;
      return { ...t, sessionPausedAcc: (t.sessionPausedAcc ?? 0) + Date.now() - t.sessionPauseAt, sessionPauseAt: undefined };
    });
    if (clock.cfg && !clock.running && !clock.view?.done) clock.resume();
  }
  function logRound() {
    clock.addRound();
    setToday(t => t ? { ...t, rounds: (t.rounds ?? 0) + 1, score: metconScore(clock.cfg!, clock.elapsed, clock.rounds + 1, clock.extra) ?? t.score } : t);
  }
  return (
    <div>
      <div className="top livehead">
        <button className="back" aria-label="Back" onClick={back}><IconBack /></button>
        <h1>{weekday(session.date)}</h1>
        <span className="grow" />
        {!clock.view && (
          <div className="sessionclock" data-testid="session-elapsed">
            <span>Elapsed</span>
            <b>{fmtClock(elapsed)}</b>
          </div>
        )}
        <button className="ghost" data-testid="session-pause" onClick={sessionPaused ? resumeSession : pauseSession}>{sessionPaused ? 'Resume' : 'Pause'}</button>
      </div>
      <div className="banner">
        <div className="stats">
          <div className="stat"><span>Energy</span><b>{kcal} kcal</b></div>
          <div className="stat"><span>Volume</span><b>{stats.volume.toLocaleString('en-US')} {profile.units}</b></div>
        </div>
        {clock.view && (
          <ClockFace clock={clock} onRound={tapRound ? logRound : undefined} onExtra={clock.cfg?.mode === 'amrap' && clock.view.done ? () => { clock.addExtra(); setToday(t => t ? { ...t, score: metconScore(clock.cfg!, clock.elapsed, clock.rounds, clock.extra + 1) ?? t.score } : t); } : undefined} onDone={() => go({ name: 'save' })} onPause={pauseSession} onResume={resumeSession} />
        )}
        {!clock.view && resting && (
          <div className="clockface rest" data-phase="REST">
            <div className="phase">REST</div>
            <div className="big">{fmtDown((today.restUntil! - now) / 1000)}</div>
            <div className="overall">{today.restHandoff && upcoming ? `Up next: ${upcoming.title}` : (today.restFor || 'Between sets')}</div>
            <button className="ghost" data-testid="skip-rest" onClick={() => setToday(t => t ? { ...t, restUntil: undefined, restFor: undefined, restHandoff: false } : t)}>Skip rest</button>
          </div>
        )}
      </div>
      <div className="exlist">
        {current && (
          <div data-testid="part">
            <div className="parthead" data-testid="part-title">{current.kind === 'warmup' ? 'Warm-up' : current.title}</div>
            <p className="partline" data-testid="part-instruction">{partLine(current.instruction, current.hint)}</p>
            {resting && today.restHandoff && upcoming && <p className="small muted" data-testid="up-next">Up next: {upcoming.title}</p>}
            {current.kind === 'warmup' && upcoming && <button className="chip" data-testid="start-part" onClick={() => goPart(pi + 1)}>Start {upcoming.title}</button>}
            {current?.metcon && today.holdClock && <button className="primary" data-testid="start-finisher" onClick={() => setToday(t => t ? { ...t, holdClock: false } : t)}>Start</button>}
          </div>
        )}
        {current?.blocks.map(({ block, bi }) => {
          const cards = block.exercises.map((ex, ei) => {
                const pat = exById(DATA, ex.exerciseId)?.pattern;
                const marks = Array.from({ length: ex.sets }, (_, i) => readMark(today, ex, block.id, ei, i));
                const done = marks.filter(m => m.logged).length;
                return (
                  <SwipeRow key={`${block.id}-${ei}`} kind={block.kind} onOpen={() => open(block, ei)} onReplace={() => { setToday(t => t ? { ...t, openKey: `${block.id}:${ei}` } : t); go({ name: 'replace' }); }} onDelete={() => onDelete(bi, ei, ex.name)}>
                    <ExerciseLine
                      exerciseId={ex.exerciseId}
                      name={ex.name}
                      pattern={pat}
                      detail={doseLine(ex, profile.units)}
                      trailing={
                        <span className="ticks" aria-label={`${done} of ${marks.length} sets`}>
                          {ex.tag && <span className="pill ss" data-testid="pair-tag">{ex.tag}</span>}
                          {marks.map((m, i) => <i key={i} className={m.logged ? 'on' : ''} />)}
                        </span>
                      }
                    />
                  </SwipeRow>
                );
              });
          const linked = current.kind !== 'warmup' && (current.metcon || current.kind === 'superset' || block.exercises.length > 1);
          return linked ? <Linked key={block.id}>{cards}</Linked> : <div key={block.id}>{cards}</div>;
        })}
      </div>
      <div className="scrollpad" />
      <div className="dock">
        <Discard />
        <button className="primary" data-testid="finish-workout" onClick={() => go(left > 0 ? { name: 'active', warn: true } : { name: 'save' })}>Finish</button>
      </div>
      {route.name === 'active' && route.warn && (
        <>
          <button className="backdrop" aria-label="Close" onClick={() => go({ name: 'active' })} />
          <div className="modal" role="dialog">
            <h2>{finisherIdle ? 'Finisher not started' : 'Unfinished sets'}</h2>
            <p className="note">{finisherIdle ? 'The finisher has not started. Save the sets you logged, or go back and start it.' : `${left} set${left === 1 ? '' : 's'} ${left === 1 ? 'is' : 'are'} still empty. Unfinished sets will be discarded. Save the sets you logged?`}</p>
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

function SwipeRow({ kind, onOpen, onReplace, onDelete, children }: { kind?: string; onOpen: () => void; onReplace: () => void; onDelete: () => void; children: ReactNode }) {
  const [dx, setDx] = useState(0);
  const dxRef = useRef(0);
  const start = useRef<{ x: number; y: number; axis?: 'x' | 'y' } | null>(null);
  const moved = useRef(false);
  return (
    <div className="swipe">
      <div className="under"><span className="go">Replace</span><span className="no">Delete</span></div>
      <div className="face" data-kind={kind} style={{ transform: `translateX(${dx}px)` }}
        onPointerDown={e => {
          if ((e.target as HTMLElement).closest('.setchip')) return;
          start.current = { x: e.clientX, y: e.clientY }; moved.current = false; e.currentTarget.setPointerCapture(e.pointerId);
        }}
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
          const action = swipeCommit(dxRef.current);
          if (action === 'replace') onReplace();
          else if (action === 'delete') onDelete();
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
  const { today, setToday, profile, setProfile, state, back, go, route, clock } = useApp();
  const now = useNow(true);
  const session = today?.session;
  const [showWarm, setShowWarm] = useState(false);
  useEffect(() => { setShowWarm(false); }, [today?.openKey]);
  const [videoOpen, setVideoOpen] = useState(false);
  const [showHist, setShowHist] = useState(false);
  const [loadsOpen, setLoadsOpen] = useState(route.name === 'logging' && route.focus === 'loads');
  const [restOpen, setRestOpen] = useState(false);
  const [armed, setArmed] = useState<number | null>(null);
  const [edit, setEdit] = useState<{ i: number; field: 'reps' | 'load' } | null>(null);
  const [current, setCurrent] = useState(0);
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

  function changeCell(i: number, field: 'reps' | 'load', dir: number) {
    if (!today || !ex || !block) return;
    const prev = readMark(today, ex, block.id, ei, i);
    const k = setKey(block.id, ei, i);
    if (field === 'reps') {
      const reps = Math.max(0, prev.reps + dir);
      setToday(t => t ? { ...t, marks: { ...t.marks, [k]: { ...readMark(t, ex, block.id, ei, i), reps } }, session: setSetReps(t.session, bi, ei, i, reps) } : t);
    } else {
      const step = profile.units === 'kg' ? 1 : 5;
      const weight = Math.max(0, prev.weight + dir * step);
      setToday(t => t ? { ...t, marks: { ...t.marks, [k]: { ...readMark(t, ex, block.id, ei, i), weight } }, session: setExerciseWeight(t.session, bi, ei, weight, i) } : t);
    }
  }
  function logIndex(index: number) {
    if (!today || !session || !ex || !block) return;
    const step = nextAfterLog(block.exercises.length, ei, index, block.exercises.map(e => e.sets));
    const warm = block.kind === 'warmup';
    const rest = block.restSec ?? (block.kind === 'main' ? profile.restCompound ?? 120 : profile.restAccessory ?? 90);
    const k = setKey(block.id, ei, index);
    const marksNext = { ...today.marks, [k]: { ...readMark(today, ex, block.id, ei, index), logged: true } };
    const partsNow = sessionParts(session).filter(p => p.kind !== 'cooldown');
    const at = partsNow.findIndex(p => p.blocks.some(b => b.block.id === block.id));
    const part = partsNow[at];
    const done = !!part && part.blocks.every(({ block: b }) => b.exercises.every((ex2, e2) => {
      if (!showsSetChips(b)) return true;
      return Array.from({ length: ex2.sets }, (_, i) => (marksNext[setKey(b.id, e2, i)] ?? readMark(today, ex2, b.id, e2, i)).logged).every(Boolean);
    }));
    const nextPart = partsNow[at + 1];
    const toFinisher = done && !!nextPart?.metcon;
    const handoffRest = done && !!nextPart && !nextPart.metcon;
    const startRest = !warm && step.rest && !toFinisher;
    setToday(t => t ? {
      ...t,
      startedAt: t.startedAt ?? Date.now(),
      marks: marksNext,
      openKey: toFinisher ? `${nextPart.blocks[0].block.id}:0` : handoffRest ? t.openKey : `${block.id}:${step.nextEi}`,
      partAt: toFinisher || handoffRest ? at + 1 : t.partAt,
      restUntil: toFinisher ? undefined : startRest ? Date.now() + rest * 1000 : undefined,
      restFor: toFinisher ? undefined : handoffRest ? nextPart.title : startRest ? ex.name : undefined,
      restHandoff: handoffRest,
      holdClock: toFinisher ? true : false,
    } : t);
    if (toFinisher || handoffRest) go({ name: 'active' });
  }
  function logNext() {
    if (nextIdx < 0) { back(); return; }
    logIndex(nextIdx);
  }
  function completeAll() {
    const pending = marks.map((m, i) => m.logged ? -1 : i).filter(i => i >= 0);
    if (!pending.length) { back(); return; }
    const last = pending[pending.length - 1];
    setToday(t => {
      if (!t || !ex || !block) return t;
      const marksNext = { ...t.marks };
      for (const i of pending) {
        const k = setKey(block.id, ei, i);
        marksNext[k] = { ...readMark(t, ex, block.id, ei, i), logged: true };
      }
      const step = nextAfterLog(block.exercises.length, ei, last, block.exercises.map(e => e.sets));
      const warm = block.kind === 'warmup';
      const rest = block.restSec ?? (block.kind === 'main' ? profile.restCompound ?? 120 : profile.restAccessory ?? 90);
      const next = handoff({
        ...t,
        startedAt: t.startedAt ?? Date.now(),
        marks: marksNext,
        openKey: `${block.id}:${step.nextEi}`,
        restUntil: !warm && step.rest ? Date.now() + rest * 1000 : t.restUntil,
        restFor: !warm && step.rest ? ex.name : t.restFor,
        restHandoff: false,
      }, block.id);
      if (next.restHandoff) queueMicrotask(() => go({ name: 'active' }));
      return next;
    });
  }
  function dropSet(index: number) {
    setToday(t => {
      if (!t || !ex || !block) return t;
      const session = removeSetAt(t.session, bi, ei, index);
      const marksNext = { ...t.marks };
      const kept = [];
      for (let i = 0; i < ex.sets; i++) {
        if (i === index) continue;
        kept.push(readMark(t, ex, block.id, ei, i));
      }
      for (let i = 0; i < ex.sets; i++) delete marksNext[setKey(block.id, ei, i)];
      kept.forEach((m, i) => { marksNext[setKey(block.id, ei, i)] = m; });
      return { ...t, session, marks: marksNext };
    });
    setArmed(null);
  }
  function shiftRest(delta: number) {
    setToday(t => t?.restUntil ? { ...t, restUntil: t.restUntil + delta } : t);
  }

  const editable = showsSetChips(block);
  const unit = ex.dose === 'distance' ? 'm' : ex.dose === 'time' ? 's' : profile.units;
  const restSec = block.restSec ?? (block.kind === 'main' ? profile.restCompound ?? 120 : 90);
  const pair = editable && block.exercises.length > 1;
  const tag = (n: number) => block.exercises[n]?.tag || `A${n + 1}`;
  const editing = edit ? marks[edit.i] : undefined;
  const clip = moveClip(ex.exerciseId);
  return (
    <div data-testid="exercise-detail">
      <div className="top stickybar">
        <button className="back" aria-label="Back" onClick={back}><IconBack /></button>
        <span className="grow" />
        <button className="iconbtn" aria-label="Favorite" onClick={() => setProfile(p => ({ ...p, favorites: fav ? (p.favorites ?? []).filter(id => id !== ex.exerciseId) : [...(p.favorites ?? []), ex.exerciseId] }))}><IconHeart on={fav} /></button>
      </div>
      <div className="detailhero compact" style={clip ? { backgroundImage: `url(${thumbUrl(clip.id)})` } : undefined}>
        {!clip && <MoveThumb exerciseId={ex.exerciseId} name={ex.name} pattern={lib?.pattern} size={72} />}
      </div>
      <h1 style={{ fontSize: 28, margin: '12px 0 4px' }}>{ex.name}</h1>
      {pair && <p className="pairline" data-testid="pair-step">{block.exercises.map((_, n) => tag(n)).join(' → ')}</p>}
      <div className="pills">
        {editable && <button data-testid="rest-pill" onClick={() => setRestOpen(true)}>Rest {String(Math.floor(restSec / 60)).padStart(2, '0')}:{String(restSec % 60).padStart(2, '0')}</button>}
        <button data-testid="video-pill" onClick={() => setVideoOpen(true)}>Video</button>
        <button data-testid="history-pill" onClick={() => setShowHist(v => !v)}>History</button>
      </div>
      {showHist && <div className="card hist" data-testid="history">{hist.length === 0 && <div className="muted">No history yet.</div>}{hist.slice(0, 4).map(h => <div key={h.date}><span>{friendlyDate(h.date)}</span><span>{h.weight ? `${h.weight} ${profile.units}` : ''} {h.reps.join('-')} {h.rating ?? ''}</span></div>)}</div>}
      {editable && (
        <>
          <div className="h3">Working sets</div>
          <div className="stable">
            <div className="shead"><span>Set</span><span>{ex.dose === 'reps' ? 'Reps' : 'Work'}</span><span>{unit}</span></div>
            {marks.map((m, i) => (
              <div key={setKey(block.id, ei, i)} className={`srow ${m.logged ? 'done' : ''} ${current === i ? 'current' : ''}`} data-testid="set-row"
                onContextMenu={e => { e.preventDefault(); setArmed(i); }}>
                <button className="snum" data-testid="set-num" aria-label={m.logged ? `Undo set ${i + 1}` : `Complete set ${i + 1}`}
                  onPointerDown={() => { const id = window.setTimeout(() => setArmed(i), 450); (window as unknown as { _arm?: number })._arm = id; }}
                  onPointerUp={() => window.clearTimeout((window as unknown as { _arm?: number })._arm)}
                  onClick={() => {
                    setCurrent(i);
                    const k = setKey(block.id, ei, i);
                    setToday(t => {
                      if (!t) return t;
                      const prev = readMark(t, ex, block.id, ei, i);
                      const next = { ...t, marks: { ...t.marks, [k]: { ...prev, logged: !prev.logged } } };
                      return prev.logged ? { ...next, restHandoff: false } : handoff(next, block.id);
                    });
                  }}
                >{m.logged ? <IconCheck /> : i + 1}</button>
                <button className="cell reps" data-testid="reps-cell" aria-label={`Reps for set ${i + 1}`} onClick={() => setEdit({ i, field: 'reps' })}>{m.reps}</button>
                <button className="cell load" data-testid="load-cell" aria-label={`Load for set ${i + 1}`} onClick={() => setEdit({ i, field: 'load' })}>{m.weight || '—'}</button>
                {armed === i && <button className="danger" data-testid="delete-set" onClick={() => dropSet(i)}>Delete set</button>}
              </div>
            ))}
            <button className="addset" data-testid="add-set" onClick={() => setToday(t => t ? { ...t, session: setSets(t.session, bi, ei, ex.sets + 1) } : t)}>+ Add Set</button>
          </div>
          <button className="between warmline" data-testid="warmup-toggle" onClick={() => setShowWarm(v => !v)}><b>Warm-up sets</b><span className="small muted">{showWarm ? 'Hide' : 'Show'}</span></button>
          {showWarm && (
            <div className="card" data-testid="warmup-sets">
              <p className="small muted">Easy passes. They are not saved as working sets.</p>
              {[0, 1].map(i => {
                const key = `warm:${ex.exerciseId}:${i}`;
                const on = !!today.marks?.[key]?.logged;
                const reps = Math.max(1, Math.round((ex.reps[0] ?? 8) * 0.6));
                const weight = warmLoad(loadChoices(profile, !!lib?.needsHandles).map(l => l.weight), ex.load?.weight ?? 0, i);
                return (
                  <button key={i} type="button" className={`srow ${on ? 'done' : ''}`} data-testid="warmup-set" onClick={() => setToday(t => t ? { ...t, marks: { ...t.marks, [key]: { reps, weight, logged: !on } } } : t)}>
                    <span className="snum">{on ? <IconCheck /> : i + 1}</span>
                    <span className="cell">{reps}</span>
                    <span className="cell">{weight || '—'}</span>
                  </button>
                );
              })}
            </div>
          )}
          <label className="field">Notes
            <textarea data-testid="exercise-notes" value={today.notes?.[ex.exerciseId] ?? ''} onChange={e => setToday(t => t ? { ...t, notes: { ...t.notes, [ex.exerciseId]: e.target.value } } : t)} placeholder="Anything to remember" />
          </label>
          <div className="scrollpad" />
        </>
      )}
      {!editable && (
        <div data-testid="readonly-detail">
          {clock.view && <ClockFace clock={clock} />}
          <p className="note">{ex.cue}</p>
          <p className="small muted">{doseLine(ex, profile.units)}</p>
        </div>
      )}
      {videoOpen && (
        <Sheet title="Video" subtitle={ex.name} onClose={() => setVideoOpen(false)}>
          {lib ? <DemoThumbs exercise={lib} /> : <p className="note">No demo for this move.</p>}
        </Sheet>
      )}
      {editable && (
        <div className="dock">
          {resting ? (
            <div className="restbar" data-testid="rest-clock">
              <button onClick={() => shiftRest(-15_000)}>-15s</button>
              <b>REST {fmt(restLeft)}</b>
              <button onClick={() => shiftRest(15_000)}>+15s</button>
              <button data-testid="skip-rest" onClick={() => setToday(t => t ? { ...t, restUntil: undefined, restFor: undefined, restHandoff: false } : t)}>Skip rest</button>
            </div>
          ) : (
            <>
              <button className="logset" data-testid="log-set" onClick={logNext}>{nextIdx < 0 ? 'Done' : 'Log Set'}</button>
              <button className="round" data-testid="complete-all" aria-label="Complete all sets" onClick={completeAll}><IconCheck /></button>
            </>
          )}
        </div>
      )}
      {restOpen && (
        <Sheet title="Rest" onClose={() => setRestOpen(false)}>
          <div className="chips">{[30, 60, 90, 120, 180].map(s => (
            <button key={s} className={restSec === s ? 'on' : ''} onClick={() => { setToday(t => t ? { ...t, session: setBlockRest(t.session, bi, s) } : t); setRestOpen(false); }}>{fmt(s)}</button>
          ))}</div>
        </Sheet>
      )}
      {edit && editing && (
        <Sheet title={edit.field === 'reps' ? (ex.dose === 'reps' ? 'Reps' : 'Work') : `Load (${unit})`} onClose={() => setEdit(null)}>
          <div className="stepper">
            <button data-testid="step-down" onClick={() => changeCell(edit.i, edit.field, -1)}>-</button>
            <b data-testid="edit-value">{edit.field === 'reps' ? editing.reps : editing.weight}</b>
            <button data-testid="step-up" onClick={() => changeCell(edit.i, edit.field, 1)}>+</button>
          </div>
        </Sheet>
      )}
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
            <MoveThumb exerciseId={e.id} name={e.name} pattern={e.pattern} size={32} />
            <div className="mid"><b className="ename" data-testid="move-name">{e.name}</b><div className="small muted">{e.pattern}{pr.load ? ` · ${pr.load.weight} ${profile.units}` : ''}</div></div>
          </button>
        );
      })}
      {list.length === 0 && <p className="empty">Nothing else fits your bags and filters.</p>}
      <div className="h3">Why swap?</div>
      <div className="chips">{reasons.map(r => <button key={r} className={why === r ? 'on' : ''} onClick={() => setWhy(why === r ? '' : r)}>{r}</button>)}</div>
    </div>
  );
}

function partLine(instruction: string, hint?: string) {
  const text = instruction.replace(/\.\s*$/, '');
  if (!hint || text.toLowerCase().includes(hint.toLowerCase())) return text;
  return `${text} · ${hint}`;
}

function fmt(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}
