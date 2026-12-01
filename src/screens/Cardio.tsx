import { useState } from 'react';
import { useApp } from '../ctx';
import { clockFor, type LogEntry } from '../engine';
import { IconBack } from '../icons';
import { cardioDose } from '../crosstalk';
import { ruckPrescription } from '../engine/cardio';
import { formatDist, hms, kcalFor, loadChoices, paceText, xpFor } from '../plan';
import { readSettings } from '../settings';
import { runElapsed } from '../track';
import { newId, today as todayDate, type RunKind } from '../today';
import { useNow } from '../useNow';

const LABEL: Record<RunKind, string> = { run: 'Run', jog: 'Jog', ruck: 'Ruck', hiit: 'Intervals' };

export function Cardio() {
  const { profile, state, setState, go, clock, toast, run, setRun } = useApp();
  const [more, setMore] = useState(false);
  const now = useNow(!!run && !run.pauseAt);
  const elapsed = run ? runElapsed(run, now) : 0;
  const shown = (() => {
    const typed = Number(run?.manual);
    if (run && Number.isFinite(typed) && typed > 0) return typed * (profile.units === 'kg' ? 1000 : 1609.344);
    return run?.meters ?? 0;
  })();

  function begin(kind: RunKind) {
    const rx = ruckPrescription(profile);
    const owned = kind === 'ruck' ? rx.load : (profile.bags.find(b => b.weight > 0)?.weight ?? 0);
    if (kind === 'ruck' && rx.pack) toast({ text: 'No bag you own is under a third of your bodyweight. Use a pack at the suggested weight.' });
    const dose = kind === 'hiit' ? null : cardioDose(state, todayDate(), kind === 'ruck' ? 'ruck' : 'run', readSettings(profile).sessionMinutes, owned);
    setRun({
      kind, startedAt: Date.now(), pausedAcc: 0, pauseAt: null, meters: 0,
      ruck: kind === 'ruck' && dose ? dose.ruck : owned,
      effort: 'moderate', manual: '',
      aimMin: dose?.minutes, aimM: dose?.distanceM,
    });
    if (dose?.softened) toast({ text: dose.note });
    if (kind === 'hiit') clock.start(clockFor('tabata', 4), 'Tabata');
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
        <h1>{run ? LABEL[run.kind] : 'Cardio'}</h1>
      </div>
      {!run && (
        <div className="exlist">
          {(['run', 'ruck', 'hiit'] as const).map(k => (
            <button key={k} className="alt" onClick={() => begin(k)}><b>{LABEL[k]}</b></button>
          ))}
        </div>
      )}
      {run && (
        <>
          {run.aimMin ? <p className="note">Aim for about {run.aimMin} min{run.aimM ? ` · ${formatDist(run.aimM, profile.units)}` : ''}.</p> : null}
          <div className="stats">
            <div className="stat"><span>Time</span><b className="neon">{hms(run.kind === 'hiit' && clock.view ? clock.elapsed : elapsed)}</b></div>
            <div className="stat"><span>Distance</span><b>{formatDist(shown, profile.units)}</b></div>
            <div className="stat"><span>Pace</span><b style={{ fontSize: 16 }}>{paceText(shown, elapsed || 1, profile.units)}</b></div>
          </div>
          {run.kind === 'ruck' && (
            <div className="chips" style={{ marginTop: 12 }}>
              {loadChoices(profile, false).map(l => <button key={l.key} className={run.ruck === l.weight ? 'on' : ''} onClick={() => setRun({ ...run, ruck: l.weight })}>{l.weight} {profile.units}</button>)}
            </div>
          )}
          {clock.view && (
            <div className="clockstrip">
              <div><div className="small muted">{clock.label} · {clock.view.sub}</div><b>{clock.view.big}</b></div>
              <span className="grow" />
              {clock.running ? <button className="ghost" onClick={clock.pause}>Pause</button> : <button className="ghost" onClick={clock.resume}>Resume</button>}
            </div>
          )}
          {run.kind === 'hiit' && !clock.cfg && (
            <div className="chips">
              <button onClick={() => clock.start(clockFor('tabata', 4), 'Tabata')}>Tabata</button>
              <button onClick={() => clock.start(clockFor('emom', 10), 'EMOM')}>EMOM</button>
              <button onClick={() => clock.start({ mode: 'tabata', minutes: 10, work: 30, rest: 30, rounds: 10 }, '30/30')}>30/30</button>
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
            {run.pauseAt ? <button className="ghost" onClick={resume}>Resume</button> : <button className="ghost" onClick={pause}>Pause</button>}
            <button className="primary" onClick={finish}>Finish</button>
          </div>
        </>
      )}
    </div>
  );
}
