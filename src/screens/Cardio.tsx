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

function CardioPlan({ kind, date, format, setFormat, onStart }: { kind: RunKind; date: string; format: 'tabata' | 'emom' | '30'; setFormat: (f: 'tabata' | 'emom' | '30') => void; onStart: () => void }) {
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
        <div className="stat"><span>Time</span><b>{clockMin} min</b></div>
        <div className="stat"><span>Distance</span><b>{meters ? formatDist(meters, profile.units) : 'Open'}</b></div>
        <div className="stat"><span>Pace</span><b style={{ fontSize: 16 }}>{pace}</b></div>
      </div>
      {kind === 'ruck' && <p className="note">Pack load about {Math.round(owned)} {profile.units}. That stays under a third of your bodyweight. Add distance before you add load.{rx.pack ? ' No bag you own is light enough, so use a pack.' : ''}</p>}
      {kind === 'hiit' && (
        <div className="chips" data-testid="interval-formats">
          <button className={format === 'tabata' ? 'on' : ''} onClick={() => setFormat('tabata')}>Tabata</button>
          <button className={format === 'emom' ? 'on' : ''} onClick={() => setFormat('emom')}>EMOM</button>
          <button className={format === '30' ? 'on' : ''} onClick={() => setFormat('30')}>30/30</button>
        </div>
      )}
      {dose?.note && <p className="note">{dose.note}</p>}
      <p className="note">Route: stay on a loop you know. Pause if you need to cross a road. The watch starts only from the button below.</p>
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
    const dayMin = week?.days.find(d => d.date === planDate)?.minutes || readSettings(profile).sessionMinutes;
    const dose = kind === 'hiit' ? null : cardioDose(state, planDate, kind === 'ruck' ? 'ruck' : kind === 'jog' ? 'jog' : 'run', dayMin, owned);
    return { rx, owned, dose, dayMin };
  }
  function start(kind: RunKind) {
    const { rx, dose, owned, dayMin } = planFor(kind);
    if (kind === 'ruck' && rx.pack) toast({ text: 'No bag you own is under a third of your bodyweight. Use a pack at the suggested weight.' });
    const plannedMin = dose?.minutes ?? dayMin;
    const cfg = kind !== 'hiit' ? null : format === 'emom' ? clockFor('emom', plannedMin) : format === '30' ? { mode: 'interval' as const, minutes: plannedMin, work: 30, rest: 30, rounds: Math.max(4, Math.round(plannedMin)) } : clockFor('tabata', plannedMin);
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
  function finish() {
    if (!run) return;
    const seconds = Math.max(1, Math.round(elapsed || clock.elapsed || 0));
    if (seconds < 60 && !confirm(`This was only ${seconds} seconds. Save it as its own session?`)) {
      setRun(null);
      clock.clear();
      go({ name: 'train' });
      return;
    }
    const minutes = Math.max(1, Math.round(seconds / 60));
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
      {!run && planned && <CardioPlan kind={planned} date={planDate} format={format} setFormat={setFormat} onStart={() => start(planned)} />}
      {run && (
        <>
          {run.aimMin ? <p className="note">Aim for about {run.aimMin} min{run.aimM ? ` · ${formatDist(run.aimM, profile.units)}` : ''}.</p> : null}
          {clock.view ? (
            <ClockFace clock={clock} onDone={finish} />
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
