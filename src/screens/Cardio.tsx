import { useState } from 'react';
import { useApp } from '../ctx';
import { ClockFace } from '../ClockFace';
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

function CardioPlan({ kind, onStart }: { kind: RunKind; onStart: () => void }) {
  const { profile, state } = useApp();
  const rx = ruckPrescription(profile);
  const owned = kind === 'ruck' ? rx.load : 0;
  const dose = kind === 'hiit' ? null : cardioDose(state, todayDate(), kind === 'ruck' ? 'ruck' : kind === 'jog' ? 'jog' : 'run', readSettings(profile).sessionMinutes, owned);
  const minutes = dose?.minutes ?? readSettings(profile).sessionMinutes;
  const meters = dose?.distanceM;
  const pace = meters && minutes ? paceText(meters, minutes * 60, profile.units) : kind === 'ruck' ? '15–20 min per mile, walking' : 'Easy enough to talk';
  return (
    <div>
      <p className="note">Nothing starts until you press Start. GPS and the clock stay off on this screen.</p>
      <div className="stats">
        <div className="stat"><span>Time</span><b>{minutes} min</b></div>
        <div className="stat"><span>Distance</span><b>{meters ? formatDist(meters, profile.units) : 'Open'}</b></div>
        <div className="stat"><span>Pace</span><b style={{ fontSize: 16 }}>{pace}</b></div>
      </div>
      {kind === 'ruck' && <p className="note">Pack load about {Math.round(owned)} {profile.units}. That stays under a third of your bodyweight. Add distance before you add load.{rx.pack ? ' No bag you own is light enough, so use a pack.' : ''}</p>}
      {kind === 'hiit' && <p className="note">Intervals. After you start, pick Tabata, EMOM, or 30/30. Keep the hard parts short and the moves simple.</p>}
      {dose?.note && <p className="note">{dose.note}</p>}
      <p className="note">Route: stay on a loop you know. Pause if you need to cross a road. The watch starts only from the button below.</p>
      <div className="dock">
        <button className="primary" data-testid="start-workout" onClick={onStart}>Start workout</button>
      </div>
    </div>
  );
}

export function Cardio() {
  const { profile, state, setState, go, clock, toast, run, setRun, route } = useApp();
  const planned = route.name === 'cardio' ? route.kind : undefined;
  const [more, setMore] = useState(false);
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
    const dose = kind === 'hiit' ? null : cardioDose(state, todayDate(), kind === 'ruck' ? 'ruck' : kind === 'jog' ? 'jog' : 'run', readSettings(profile).sessionMinutes, owned);
    return { rx, owned, dose };
  }
  function start(kind: RunKind) {
    const { rx, dose, owned } = planFor(kind);
    if (kind === 'ruck' && rx.pack) toast({ text: 'No bag you own is under a third of your bodyweight. Use a pack at the suggested weight.' });
    setRun(startRun(kind, Date.now(), {
      minutes: dose?.minutes,
      meters: dose?.distanceM,
      ruck: kind === 'ruck' ? (dose?.ruck || owned) : 0,
    }));
    if (dose?.softened) toast({ text: dose.note });
    if (kind === 'hiit') clock.start({ ...clockFor('tabata', dose?.minutes ?? readSettings(profile).sessionMinutes), ready: 10 }, 'Tabata');
  }
  function pause() {
    setRun(r => r && !r.pauseAt ? { ...r, pauseAt: Date.now() } : r);
    if (clock.running) clock.pause();
  }
  function resume() {
    setRun(r => r?.pauseAt ? { ...r, pausedAcc: r.pausedAcc + Date.now() - r.pauseAt, pauseAt: null } : r);
    if (clock.cfg && !clock.running) clock.resume();
  }
  function finish() {
    if (!run) return;
    const seconds = Math.max(1, Math.round(elapsed || clock.elapsed || 0));
    const minutes = Math.max(1, Math.round(seconds / 60));
    const kcal = kcalFor(minutes, profile.bodyweight, profile.units, run.kind === 'hiit' ? 'hiit' : run.kind);
    const id = newId();
    const entry: LogEntry = {
      id, date: todayDate(), kind: 'offplan', title: LABEL[run.kind], seconds, kcal, distanceM: shown,
      xp: xpFor(0, run.kind === 'ruck' ? run.ruck : 0, minutes),
      offplan: { type: LABEL[run.kind], minutes, effort: run.effort, distanceM: shown, ruck: run.kind === 'ruck' ? run.ruck : undefined, kcal },
    };
    setState(s => ({ ...s, log: [...s.log, entry] }));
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
      </div>
      {!run && !planned && (
        <div className="exlist">
          {(['run', 'ruck', 'hiit'] as const).map(k => (
            <button key={k} className="alt" onClick={() => go({ name: 'cardio', kind: k })}><b>{LABEL[k]}</b><span className="small muted">See the plan, then start</span></button>
          ))}
        </div>
      )}
      {!run && planned && <CardioPlan kind={planned} onStart={() => start(planned)} />}
      {run && (
        <>
          {run.aimMin ? <p className="note">Aim for about {run.aimMin} min{run.aimM ? ` · ${formatDist(run.aimM, profile.units)}` : ''}.</p> : null}
          {clock.view ? (
            <ClockFace clock={clock} />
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
          {run.kind === 'hiit' && !clock.cfg && (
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
            {run.pauseAt ? <button className="ghost" onClick={resume}>Resume</button> : <button className="ghost" onClick={pause}>Pause</button>}
            <button className="primary" data-testid="finish-workout" onClick={finish}>Finish</button>
          </div>
        </>
      )}
    </div>
  );
}
