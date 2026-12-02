import { useState } from 'react';
import { useApp } from '../ctx';
import { ClockFace } from '../ClockFace';
import { rememberHealth } from '../health-connect';
import { clockFor, fmtClock, type LogEntry } from '../engine';
import { IconBack } from '../icons';
import { cardioDose } from '../crosstalk';
import { ruckPrescription } from '../engine/cardio';
import { formatDist, hms, kcalFor, loadChoices, paceText, xpFor } from '../plan';
import { startRun } from '../preview';
import { readSettings } from '../settings';
import { runElapsed } from '../track';
import { newId, today as todayDate, type RunKind } from '../today';
import { useNow } from '../useNow';
import { Discard } from './Discard';

const LABEL: Record<RunKind, string> = { run: 'Run', jog: 'Jog', ruck: 'Ruck', hiit: 'Intervals' };

function CardioPlan({ kind, date, format, setFormat, work, rest, rounds, setWork, setRest, setRounds, onStart }: {
  kind: RunKind; date: string; format: 'tabata' | 'emom' | '30'; setFormat: (f: 'tabata' | 'emom' | '30') => void;
  work: number; rest: number; rounds: number; setWork: (n: number) => void; setRest: (n: number) => void; setRounds: (n: number) => void; onStart: () => void;
}) {
  const { profile, state, week } = useApp();
  const day = week?.days.find(d => d.date === date);
  const rx = ruckPrescription(profile);
  const owned = kind === 'ruck' ? rx.load : 0;
  const base = day?.minutes || readSettings(profile).sessionMinutes;
  const dose = kind === 'hiit' ? null : cardioDose(state, date, kind === 'ruck' ? 'ruck' : kind === 'jog' ? 'jog' : 'run', base, owned);
  const minutes = day?.minutes ?? dose?.minutes ?? base;
  const clockMin = kind !== 'hiit' ? minutes : Math.round((format === 'emom' ? clockFor('emom', minutes) : format === '30' ? { minutes } : clockFor('tabata', minutes)).minutes);
  const meters = dose?.distanceM;
  const pace = meters && minutes ? paceText(meters, minutes * 60, profile.units) : kind === 'ruck' ? '15–20 min per mile, walking' : 'Easy enough to talk';
  return (
    <div>
      <p className="note">Nothing starts until you press Start. GPS and the clock stay off on this screen.</p>
      <div className="stats">
        <div className="stat"><span>Time</span><b>{kind === 'hiit' ? `${Math.max(1, Math.round(rounds * (work + rest) / 60))} min` : `${clockMin} min`}</b></div>
        {kind !== 'hiit' && <div className="stat"><span>Distance</span><b>{meters ? formatDist(meters, profile.units) : 'Open'}</b></div>}
        {kind !== 'hiit' && <div className="stat"><span>Pace</span><b style={{ fontSize: 16 }}>{pace}</b></div>}
      </div>
      {kind === 'ruck' && <p className="note">Pack load about {Math.round(owned)} {profile.units}. That stays under a third of your bodyweight. Add distance before you add load.{rx.pack ? ' No bag you own is light enough, so use a pack.' : ''}</p>}
      {kind === 'hiit' && (
        <div className="chips" data-testid="interval-formats">
          <button className={format === 'tabata' ? 'on' : ''} onClick={() => setFormat('tabata')}>Tabata</button>
          <button className={format === 'emom' ? 'on' : ''} onClick={() => setFormat('emom')}>EMOM</button>
          <button className={format === '30' ? 'on' : ''} onClick={() => setFormat('30')}>30/30</button>
        </div>
      )}
      {kind === 'hiit' && (
        <div className="card" data-testid="interval-editor">
          <div className="between"><span>Work</span><b data-testid="interval-work">{work}s</b><button type="button" className="tap" onClick={() => setWork(Math.max(10, work - 5))}>-</button><button type="button" className="tap" onClick={() => setWork(work + 5)}>+</button></div>
          <div className="between"><span>Rest</span><b data-testid="interval-rest">{rest}s</b><button type="button" className="tap" onClick={() => setRest(Math.max(0, rest - 5))}>-</button><button type="button" className="tap" onClick={() => setRest(rest + 5)}>+</button></div>
          <div className="between"><span>Rounds</span><b data-testid="interval-rounds">{rounds}</b><button type="button" className="tap" onClick={() => setRounds(Math.max(1, rounds - 1))}>-</button><button type="button" className="tap" onClick={() => setRounds(rounds + 1)}>+</button></div>
        </div>
      )}
      {dose?.note && <p className="note">{dose.note}</p>}
      {kind !== 'hiit' && <p className="note">Route: stay on a loop you know. Pause if you need to cross a road. The watch starts only from the button below.</p>}
      <div className="dock">
        <button className="primary" data-testid="start-workout" onClick={onStart}>Start workout</button>
      </div>
    </div>
  );
}

export function Cardio() {
  const { profile, state, setState, week, go, clock, toast, run, setRun, route } = useApp();
  const planned = route.name === 'cardio' ? route.kind : undefined;
  const planDate = route.name === 'cardio' && route.date ? route.date : todayDate();
  const fromPlan = route.name === 'cardio' && !!route.date;
  const [format, setFormat] = useState<'tabata' | 'emom' | '30'>('tabata');
  const [work, setWork] = useState(20);
  const [restSec, setRestSec] = useState(10);
  const [rounds, setRounds] = useState(8);
  const [more, setMore] = useState(false);
  const [shortAsk, setShortAsk] = useState<number | null>(null);
  const now = useNow(!!run && !run.pauseAt);
  const elapsed = run ? runElapsed(run, now) : 0;
  const shown = (() => {
    const typed = Number(run?.manual);
    if (run && Number.isFinite(typed) && typed > 0) return typed * (profile.units === 'kg' ? 1000 : 1609.344);
    return run?.meters ?? 0;
  })();

  function planFor(kind: RunKind) {
    const rx = ruckPrescription(profile);
    const owned = kind === 'ruck' ? rx.load : 0;
    const dayMin = week?.days.find(d => d.date === planDate)?.minutes || readSettings(profile).sessionMinutes;
    const dose = kind === 'hiit' ? null : cardioDose(state, planDate, kind === 'ruck' ? 'ruck' : kind === 'jog' ? 'jog' : 'run', dayMin, owned);
    return { rx, owned, dose, dayMin };
  }
  function start(kind: RunKind) {
    const { rx, dose, owned, dayMin } = planFor(kind);
    if (kind === 'ruck' && rx.pack) toast({ text: 'No bag you own is under a third of your bodyweight. Use a pack at the suggested weight.' });
    const plannedMin = dose?.minutes ?? dayMin;
    const cfg = kind !== 'hiit' ? null : format === 'emom' ? { ...clockFor('emom', plannedMin), window: 60 } : format === '30' ? { mode: 'interval' as const, minutes: Math.max(1, Math.round((work + restSec) * rounds / 60)), work, rest: restSec, rounds } : { mode: 'tabata' as const, minutes: Math.max(1, Math.round((work + restSec) * rounds / 60)), work, rest: restSec, rounds, ready: 10 };
    const minutes = cfg ? Math.max(1, Math.round(cfg.minutes)) : plannedMin;
    setRun(startRun(kind, Date.now(), {
      minutes, meters: dose?.distanceM,
      ruck: kind === 'ruck' ? (dose?.ruck || owned) : 0,
      date: planDate, planned: fromPlan,
    }));
    if (dose?.softened) toast({ text: dose.note });
    if (cfg) clock.start({ ...cfg, minutes, ready: 10 }, format === 'emom' ? 'EMOM' : format === '30' ? '30/30' : 'Tabata');
  }
  function pause() {
    setRun(r => r && !r.pauseAt ? { ...r, pauseAt: Date.now() } : r);
    if (clock.running) clock.pause();
  }
  function resume() {
    setRun(r => r?.pauseAt ? { ...r, pausedAcc: r.pausedAcc + Date.now() - r.pauseAt, pauseAt: null } : r);
    if (clock.cfg && !clock.running) clock.resume();
  }
  function finish(force = false) {
    if (!run) return;
    const seconds = Math.max(1, Math.round(elapsed || clock.elapsed || 0));
    if (seconds < 60 && !force) { setShortAsk(seconds); return; }
    const minutes = Math.max(0, Math.round(seconds / 60));
    const kcal = kcalFor(minutes, profile.bodyweight, profile.units, run.kind === 'hiit' ? 'hiit' : run.kind);
    const id = newId();
    const when = run.planned && run.date ? run.date : todayDate();
    const entry: LogEntry = run.planned ? {
      id, date: when, kind: 'session', title: LABEL[run.kind], seconds, kcal, distanceM: shown,
      xp: xpFor(0, run.kind === 'ruck' ? run.ruck : 0, minutes),
      session: {
        kind: 'wod', code: run.kind === 'hiit' ? 'I' : run.kind === 'ruck' ? 'L' : 'E', date: when, dayName: LABEL[run.kind],
        programId: profile.programId, blockName: LABEL[run.kind], week: 1, deload: false, readiness: 'normal', minutes,
        items: [], why: `${LABEL[run.kind]} for ${minutes} min.`, reasons: [], blocks: [],
      },
    } : {
      id, date: when, kind: 'offplan', title: LABEL[run.kind], seconds, kcal, distanceM: shown,
      xp: xpFor(0, run.kind === 'ruck' ? run.ruck : 0, minutes),
      offplan: { type: LABEL[run.kind], minutes, effort: run.effort, distanceM: shown, ruck: run.kind === 'ruck' ? run.ruck : undefined, kcal },
    };
    setState(s => ({ ...s, log: [...s.log, entry] }));
    rememberHealth((savedId, health) => setState(s => ({ ...s, log: s.log.map(l => l.id === savedId ? { ...l, health } : l) })), entry, profile);
    setRun(null);
    clock.clear();
    toast({ text: `${LABEL[run.kind]} saved` });
    go({ name: 'summary', id });
  }

  return (
    <div>
      <div className="top">
        <button className="back" aria-label="Back" onClick={() => go({ name: 'train' })}><IconBack /></button>
        <h1>{run ? LABEL[run.kind] : planned ? LABEL[planned] : 'Cardio'}</h1>
        {run && (
          <>
            <span className="grow" />
            <div className="sessionclock" data-testid="session-elapsed">
              <span>Elapsed</span>
              <b>{fmtClock(elapsed)}</b>
            </div>
          </>
        )}
      </div>
      {!run && !planned && (
        <div className="exlist">
          {(['run', 'ruck', 'hiit'] as const).map(k => (
            <button key={k} className="alt" onClick={() => go({ name: 'cardio', kind: k })}><b>{LABEL[k]}</b><span className="small muted">See the plan, then start</span></button>
          ))}
        </div>
      )}
      {!run && planned && <CardioPlan kind={planned} date={planDate} format={format} setFormat={f => { setFormat(f); if (f === 'tabata') { setWork(20); setRestSec(10); setRounds(8); } if (f === '30') { setWork(30); setRestSec(30); setRounds(10); } if (f === 'emom') { setWork(40); setRestSec(20); setRounds(10); } }} work={work} rest={restSec} rounds={rounds} setWork={setWork} setRest={setRestSec} setRounds={setRounds} onStart={() => start(planned)} />}
      {run && (
        <>
          {run.aimMin ? <p className="note">Aim for about {run.aimMin} min{run.aimM ? ` · ${formatDist(run.aimM, profile.units)}` : ''}.</p> : null}
          {clock.view ? (
            <ClockFace clock={clock} onPause={pause} onResume={resume} onDone={() => finish()} />
          ) : (
            <div className="clockface">
              <div className="phase">ELAPSED</div>
              <div className="big">{hms(elapsed)}</div>
              <div className="overall">{formatDist(shown, profile.units)} · {paceText(shown, elapsed || 1, profile.units)}</div>
            </div>
          )}
          <div className="stats">
            <div className="stat"><span>Time</span><b className="neon">{clock.view ? fmtClock(elapsed) : hms(elapsed)}</b></div>
            <div className="stat"><span>Distance</span><b>{formatDist(shown, profile.units)}</b></div>
            <div className="stat"><span>Pace</span><b style={{ fontSize: 16 }}>{paceText(shown, elapsed || 1, profile.units)}</b></div>
          </div>
          {run.kind === 'ruck' && (
            <div className="chips" style={{ marginTop: 12 }}>
              {loadChoices(profile, false).map(l => <button key={l.key} className={run.ruck === l.weight ? 'on' : ''} onClick={() => setRun({ ...run, ruck: l.weight })}>{l.weight} {profile.units}</button>)}
            </div>
          )}
          {run.kind === 'hiit' && !clock.cfg && !clock.startAt && (
            <div className="chips">
              <button onClick={() => clock.start({ ...clockFor('tabata', run.aimMin ?? 8), ready: 10 }, 'Tabata')}>Tabata</button>
              <button onClick={() => clock.start({ ...clockFor('emom', run.aimMin ?? 10), ready: 10 }, 'EMOM')}>EMOM</button>
              <button onClick={() => clock.start({ mode: 'interval', minutes: 10, work: 30, rest: 30, rounds: 10, ready: 10 }, '30/30')}>30/30</button>
            </div>
          )}
          <button className="linkish" style={{ marginTop: 14 }} onClick={() => setMore(v => !v)}>{more ? 'Less' : 'More'}</button>
          {more && (
            <>
              <div className="field">Distance ({profile.units === 'kg' ? 'km' : 'mi'})<input inputMode="decimal" value={run.manual} placeholder="Type a distance" onChange={e => setRun({ ...run, manual: e.target.value })} /></div>
              <div className="seg">
                {(['low', 'moderate', 'hard'] as const).map(e => <button key={e} className={run.effort === e ? 'on' : ''} onClick={() => setRun({ ...run, effort: e })}>{e}</button>)}
              </div>
            </>
          )}
          <div className="dock">
            <Discard />
            {!clock.view && (run.pauseAt ? <button className="ghost" data-testid="session-pause" onClick={resume}>Resume</button> : <button className="ghost" data-testid="session-pause" onClick={pause}>Pause</button>)}
            <button className="primary" data-testid="finish-workout" onClick={() => finish()}>Finish</button>
          </div>
        </>
      )}
      {shortAsk != null && (
        <>
          <button className="backdrop" aria-label="Close" onClick={() => setShortAsk(null)} />
          <div className="modal" role="dialog" aria-label="Save this short session?">
            <h2>Save this short session?</h2>
            <p className="note">This was only {shortAsk} seconds. Save it, keep going, or throw it out.</p>
            <div className="actions">
              <button className="ghost" data-testid="resume-short" onClick={() => setShortAsk(null)}>Resume</button>
              <button className="ghost" data-testid="discard-short" onClick={() => { setShortAsk(null); setRun(null); clock.clear(); go({ name: 'train' }); }}>Discard</button>
              <button className="primary" data-testid="confirm-yes" onClick={() => { setShortAsk(null); finish(true); }}>Save</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
