import { useState } from 'react';
import { useApp } from '../ctx';
import { DATA, exById, type Readiness, type Session } from '../engine';
import { BodyFig, IconBack, IconDots, IconUp } from '../icons';
import { ExerciseLine, MoveThumb } from '../move';
import {
  addExercise, applyStyle, blockShape, countWork, freshIds, heavySingle, moveRow, muscleZone, removeAt, sessionParts,
  sessionMuscles, setRepTarget, setSets, supersetWithNeighbor, type RepStyle,
} from '../plan';
import { Linked } from '../Linked';
import { Rx } from '../Rx';
import { scaleSession } from '../readiness';
import { Sheet } from '../ui';
import { TIMING, reshapeDuration } from '../timing';
import { commitStartedWorkout } from '../preview';
import { buildPreset } from '../presets';
import { loggedDates } from '../week';
import { Discard } from './Discard';

function partLine(instruction: string, hint?: string) {
  const text = instruction.replace(/\.\s*$/, '');
  if (!hint || text.toLowerCase().includes(hint.toLowerCase())) return text;
  return `${text} · ${hint}`;
}

function firstMain(session: Session) {
  const bi = session.blocks.findIndex(b => b.kind === 'main' && b.exercises.length);
  return bi < 0 ? null : { bi, ei: 0 };
}

export function Overview() {
  const { profile, state, today, setToday, week, setWeek, go, back, route, toast } = useApp();
  const session = today?.session;
  const [menu, setMenu] = useState<{ bi: number; ei: number } | null>(() => (route.name === 'overview' && route.menu && session ? firstMain(session) : null));
  const [panel, setPanel] = useState<'root' | 'reps' | 'advanced' | 'add'>('root');
  const [drag, setDrag] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const [warmOpen, setWarmOpen] = useState(false);
  const [adjust, setAdjust] = useState(false);
  if (!session) return <div className="empty">No workout yet. <button className="linkish" onClick={() => go({ name: 'train' })}>Back to Train</button></div>;

  const rows: { bi: number; ei: number }[] = [];
  session.blocks.forEach((b, bi) => { if (b.kind !== 'cooldown') b.exercises.forEach((_, ei) => rows.push({ bi, ei })); });
  const muscles = sessionMuscles(session).slice(0, 4);
  const work = countWork(session);
  const fresh = freshIds(state, session);
  const picked = menu ? session.blocks[menu.bi]?.exercises[menu.ei] : undefined;

  const edit = (next: Session) => setToday(t => t ? { ...t, session: next } : t);
  const started = !!today?.startedAt;
  const feel = today?.readiness ?? session.readiness;
  const minutes = today?.minutes ?? session.minutes;
  const chosen = TIMING.durationOptions.reduce((best, m) => Math.abs(m - minutes) < Math.abs(best - minutes) ? m : best, TIMING.durationOptions[0]);

  function tune(nextFeel: Readiness, nextMinutes: number) {
    if (!today || today.startedAt) return;
    const base = today.plan ?? today.session;
    const shaped = reshapeDuration(base, nextMinutes, undefined);
    const scaled = nextFeel === 'normal' ? shaped : scaleSession(shaped, nextFeel, profile);
    setToday({ ...today, plan: base, readiness: nextFeel, minutes: shaped.minutes, session: scaled });
  }

  return (
    <div>
      <div className="top">
        <button className="back" aria-label="Back" onClick={back}><IconBack /></button>
        <h1>{session.dayName}</h1>
      </div>
      {fresh.size > 0 && <div className="pill new" style={{ margin: '8px 0' }}>{fresh.size} new {fresh.size === 1 ? 'exercise' : 'exercises'}</div>}
      <div className="between" style={{ marginTop: 8 }}>
        <b>{work.exercises} exercises{work.warm ? ' + warm-up' : ''} · {session.minutes} min</b>
        <button className="chip" onClick={() => setPanel('add')}>Add</button>
      </div>
      <div className="exlist" style={{ marginTop: 8 }}>
        {sessionParts(session).map(part => {
          if (part.kind === 'cooldown') return null;
          if (part.kind === 'warmup' && !warmOpen) {
            const first = part.blocks[0]?.block.exercises[0];
            return (
              <button key="warm" className="exrow" onClick={() => setWarmOpen(true)}>
                <ExerciseLine exerciseId={first?.exerciseId} name="Warm-up" pattern="squat" detail={part.instruction} />
                <span className="pill">Show</span>
              </button>
            );
          }
          return (
            <div key={`${part.kind}-${part.title}-${part.blocks[0]?.bi ?? 0}`} className={part.kind === 'superset' ? 'block ss' : 'block'} data-testid="part">
              {part.kind === 'warmup' ? null : <div className="parthead" data-testid="part-title">{part.title}</div>}
              {part.kind === 'warmup' && <div className="between"><div className="parthead" data-testid="part-title">Warm-up</div><button className="linkish" onClick={() => setWarmOpen(false)}>Hide</button></div>}
              <p className="partline" data-testid="part-instruction">{partLine(part.instruction, part.hint)}</p>
              {part.blocks.map(({ block, bi }) => {
                const cards = block.exercises.map((ex, ei) => {
                const idx = rows.findIndex(r => r.bi === bi && r.ei === ei);
                const pat = exById(DATA, ex.exerciseId)?.pattern;
                const item = session.items.find(i => i.exerciseId === ex.exerciseId);
                const rising = !!item?.reasons.includes('REP_LADDER') || ex.reps.some((n, i) => i > 0 && n > ex.reps[0]);
                return (
                  <div key={`${block.id}-${ex.exerciseId}-${idx}`} className="exrow" data-idx={idx} style={drag === idx ? { outline: '1px solid #00d4ff' } : undefined}>
                    <button className="grip" aria-label={`Reorder ${ex.name}`}
                      onPointerDown={e => {
                        let from = idx;
                        e.currentTarget.setPointerCapture(e.pointerId);
                        const moveEv = (ev: PointerEvent) => {
                          const hit = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-idx]');
                          const to = hit ? Number((hit as HTMLElement).dataset.idx) : from;
                          if (!Number.isNaN(to) && to !== from && Math.abs(ev.clientY - e.clientY) > 8) {
                            setToday(t => t ? { ...t, session: moveRow(t.session, from, to) } : t);
                            from = to;
                            setDrag(to);
                          }
                        };
                        const up = () => { setDrag(null); window.removeEventListener('pointermove', moveEv); window.removeEventListener('pointerup', up); };
                        window.addEventListener('pointermove', moveEv);
                        window.addEventListener('pointerup', up);
                      }}>⋮⋮</button>
                    <MoveThumb exerciseId={ex.exerciseId} pattern={pat} name={ex.name} size={32} />
                    <button className="mid" data-testid="exercise-open" onClick={() => { setToday(t => t ? { ...t, openKey: `${block.id}:${ei}` } : t); go({ name: 'logging' }); }}>
                      <b className="ename" data-testid="move-name">{ex.name}</b>
                      <div className="small muted">{item?.reasons.includes('TEMPO') ? 'Slow tempo' : ''}{item?.reasons.includes('LEGS_EASY') ? ' Easier today' : ''} {rising && <IconUp />}</div>
                    </button>
                    <Rx ex={ex} units={profile.units} hideSets={part.metcon} />
                    <button className="iconbtn" aria-label={`Options for ${ex.name}`} onClick={() => { setMenu({ bi, ei }); setPanel('root'); }}><IconDots /></button>
                  </div>
                );
                });
                const linked = part.metcon || part.kind === 'superset' || block.exercises.length > 1;
                return linked ? <Linked key={block.id}>{cards}</Linked> : <div key={block.id}>{cards}</div>;
              })}
            </div>
          );
        })}
      </div>
      <button className="alt" data-testid="adjust-workout" onClick={() => setAdjust(true)}>
        <b>Adjust</b>
        <span className="small muted">{session.why} · {feel === 'beat' ? 'Beat up' : feel[0].toUpperCase() + feel.slice(1)} · {chosen} min</span>
      </button>
      {today?.preset && !started && (
        <button className="ghost shuffle" data-testid="shuffle-workout" onClick={() => {
          const preset = today.preset!;
          const seed = preset.seed + 1;
          try {
            const next = buildPreset(DATA, profile, state, { id: preset.id, date: session.date, minutes: profile.sessionMinutes || session.minutes, readiness: today.readiness, seed });
            setToday({ ...today, preset: { ...preset, seed }, session: next, plan: next, minutes: next.minutes });
          } catch { toast({ text: 'Add a body weight and a bag in Profile first.' }); }
        }}>Shuffle</button>
      )}
      <div className="muscles" data-testid="muscles" key={session.blocks.map(b => b.exercises.map(e => `${e.exerciseId}:${e.sets}`).join(',')).join('|')}>
        {muscles.map(m => (
          <div key={m.name} className="mchip">
            <BodyFig zone={muscleZone(m.name)} />
            <b>{m.pct}%</b>
            <span>{m.name}</span>
          </div>
        ))}
      </div>
      <div className="scrollpad" />
      <div className="dock">
        {started && <Discard />}
        <button className="primary" data-testid="start-workout" onClick={() => {
          if (!today) return;
          if (today.startedAt) { go({ name: 'active' }); return; }
          const committed = commitStartedWorkout(week, today, Date.now(), loggedDates(state));
          if (committed.week) setWeek(committed.week);
          setToday(committed.today);
          go({ name: 'active' });
        }}>{started ? 'Resume workout' : 'Start workout'}</button>
      </div>
      {adjust && (
        <Sheet title="Adjust" subtitle={session.why} onClose={() => setAdjust(false)}>
          {started ? <p className="note">Duration stays as it was when you started.</p> : (
            <>
              <div className="field">How do you feel?
                <div className="seg" data-testid="readiness">{(['fresh', 'normal', 'beat'] as const).map(f => (
                  <button key={f} type="button" className={feel === f ? 'on' : ''} onClick={() => tune(f, chosen)}>{f === 'beat' ? 'Beat up' : f[0].toUpperCase() + f.slice(1)}</button>
                ))}</div>
              </div>
              <div className="field">Duration
                <div className="seg">{TIMING.durationOptions.map(m => (
                  <button key={m} type="button" className={m === chosen ? 'on' : ''} onClick={() => tune(feel, m)}>{m} min</button>
                ))}</div>
              </div>
            </>
          )}
        </Sheet>
      )}
      {menu && picked && panel !== 'add' && (
        <Sheet title={picked.name} onClose={() => { setMenu(null); setPanel('root'); }}>
          {panel === 'root' && (
            <>
              <p className="small muted">{sessionParts(session).find(p => p.blocks.some(x => x.bi === menu.bi))?.instruction}</p>
              <button className="item" onClick={() => { setToday(t => t ? { ...t, openKey: `${session.blocks[menu.bi].id}:${menu.ei}` } : t); go({ name: 'replace' }); }}>Replace exercise</button>
              <button className="item" onClick={() => {
                const next = supersetWithNeighbor(session, menu.bi, menu.ei);
                setMenu(null);
                if (blockShape(next) === blockShape(session)) return;
                edit(next);
                toast({ text: 'Added to a superset' });
              }}>Add to superset</button>
              <button className="item" onClick={() => {
                const key = `${session.blocks[menu.bi].id}:${menu.ei}:${picked.sets}`;
                const reduced = Math.max(0, Math.round((picked.load?.weight ?? 0) * 0.8));
                setToday(t => t ? {
                  ...t,
                  session: setSets(session, menu.bi, menu.ei, picked.sets + 1),
                  marks: { ...t.marks, [key]: { reps: picked.reps.at(-1) ?? 8, weight: reduced, logged: false } },
                  drops: { ...t.drops, [key]: true },
                } : t);
                setMenu(null);
              }}>Add dropset</button>
              <button className="item" onClick={() => setPanel('reps')}>Rep progression</button>
              <button className="item" onClick={() => setPanel('advanced')}>Advanced</button>
              <button className="item danger" onClick={() => {
                const name = picked.name;
                const prev = session;
                edit(removeAt(session, menu.bi, menu.ei));
                setMenu(null);
                toast({ text: `Removed ${name}`, undo: () => setToday(t => t ? { ...t, session: prev } : t) });
              }}>Remove exercise</button>
            </>
          )}
          {panel === 'reps' && (['straight', 'pyramid', 'reverse'] as RepStyle[]).map(style => (
            <button key={style} className="item" onClick={() => { edit(applyStyle(session, menu.bi, menu.ei, style)); setPanel('root'); }}>
              <b>{style === 'reverse' ? 'Reverse pyramid' : style[0].toUpperCase() + style.slice(1)}</b>
            </button>
          ))}
          {panel === 'advanced' && (
            <div>
              <div className="field">Number of sets
                <div className="between">
                  <button className="ghost" onClick={() => edit(setSets(session, menu.bi, menu.ei, picked.sets - 1))}>-</button>
                  <b className="kbd">{picked.sets}</b>
                  <button className="ghost" onClick={() => edit(setSets(session, menu.bi, menu.ei, picked.sets + 1))}>+</button>
                </div>
              </div>
              <div className="field">Reps
                <input type="number" value={picked.reps[0] ?? 8} onChange={e => edit(setRepTarget(session, menu.bi, menu.ei, +e.target.value))} />
              </div>
              <p className="note">Estimated heavy single: <b>{heavySingle(picked.load?.weight ?? 0, picked.reps[0] ?? 8) || '—'} {profile.units}</b>. A rough estimate from reps and load. A sandbag is not a barbell max.</p>
            </div>
          )}
        </Sheet>
      )}
      {panel === 'add' && (
        <Sheet title="Add exercise" onClose={() => setPanel('root')}>
          <input className="search" placeholder="Search moves" value={q} onChange={e => setQ(e.target.value)} />
          {DATA.exercises.filter(e => !q.trim() || e.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 40).map(e => (
            <button key={e.id} className="item" onClick={() => { edit(addExercise(DATA, profile, state, session, e)); setPanel('root'); }}>
              <MoveThumb exerciseId={e.id} pattern={e.pattern} name={e.name} size={40} /><div><b className="ename">{e.name}</b><div className="small muted">{e.pattern}</div></div>
            </button>
          ))}
        </Sheet>
      )}
    </div>
  );
}
