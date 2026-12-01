import { useEffect, useRef, useState } from 'react';
import { useApp } from '../ctx';
import { clockFor, type LogEntry } from '../engine';
import { IconBack } from '../icons';
import { formatDist, haversine, hms, kcalFor, loadChoices, paceText, xpFor } from '../plan';
import { newId, today as todayDate } from '../today';
import { useNow } from '../useNow';

type Kind = 'run' | 'jog' | 'ruck' | 'hiit';
const LABELS: Record<Kind, string> = { run: 'Run', jog: 'Jog', ruck: 'Ruck', hiit: 'HIIT' };

export function Cardio() {
  const { profile, setState, go, clock, toast } = useApp();
  const [kind, setKind] = useState<Kind>('run');
  const [running, setRunning] = useState(false);
  const [started, setStarted] = useState<number | null>(null);
  const [pausedAcc, setPausedAcc] = useState(0);
  const [pauseAt, setPauseAt] = useState<number | null>(null);
  const [meters, setMeters] = useState(0);
  const [gps, setGps] = useState<'idle' | 'on' | 'off'>('idle');
  const [manual, setManual] = useState('');
  const [ruck, setRuck] = useState(profile.bags.find(b => b.weight > 0)?.weight ?? profile.kettlebells[0]?.weight ?? 0);
  const [effort, setEffort] = useState<'low' | 'moderate' | 'hard'>('moderate');
  const watch = useRef<number | null>(null);
  const last = useRef<{ lat: number; lng: number } | null>(null);
  const now = useNow(running || !!clock.cfg);
  const elapsed = started == null ? 0 : ((pauseAt ?? now) - started - pausedAcc) / 1000;

  useEffect(() => () => { if (watch.current != null) navigator.geolocation.clearWatch(watch.current); }, []);

  function begin() {
    setStarted(Date.now());
    setRunning(true);
    setPauseAt(null);
    if (kind === 'hiit') return;
    if (!navigator.geolocation) { setGps('off'); return; }
    watch.current = navigator.geolocation.watchPosition(pos => {
      const pt = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      if (last.current) {
        const d = haversine(last.current, pt);
        if (d >= 4 && d < 250) setMeters(m => m + d);
      }
      last.current = pt;
      setGps('on');
    }, () => setGps('off'), { enableHighAccuracy: true, maximumAge: 2000 });
  }
  function pause() {
    setRunning(false);
    setPauseAt(Date.now());
  }
  function resume() {
    if (pauseAt) setPausedAcc(a => a + Date.now() - pauseAt);
    setPauseAt(null);
    setRunning(true);
  }
  function finish() {
    if (watch.current != null) navigator.geolocation.clearWatch(watch.current);
    const seconds = Math.max(1, Math.round(elapsed || (clock.elapsed ?? 0)));
    const unitM = profile.units === 'kg' ? 1000 : 1609.344;
    const typed = Number(manual);
    const distanceM = Number.isFinite(typed) && typed > 0 ? typed * unitM : meters;
    const minutes = Math.max(1, Math.round(seconds / 60));
    const kcal = kcalFor(minutes, profile.bodyweight, profile.units, kind);
    const id = newId();
    const entry: LogEntry = {
      id, date: todayDate(), kind: 'offplan', title: LABELS[kind], seconds, kcal, xp: xpFor(0, kind === 'ruck' ? ruck : 0, minutes), distanceM,
      offplan: { type: LABELS[kind], minutes, effort, distanceM, ruck: kind === 'ruck' ? ruck : undefined, kcal },
    };
    setState(s => ({ ...s, log: [...s.log, entry] }));
    clock.clear();
    toast({ text: `${LABELS[kind]} saved` });
    go({ name: 'summary', id });
  }

  const shownMeters = (() => {
    const typed = Number(manual);
    if (Number.isFinite(typed) && typed > 0) return typed * (profile.units === 'kg' ? 1000 : 1609.344);
    return meters;
  })();

  return (
    <div>
      <div className="top">
        <button className="back" aria-label="Back" onClick={() => go({ name: 'train' })}><IconBack /></button>
        <h1>Cardio</h1>
      </div>
      <div className="seg" style={{ margin: '10px 0' }}>
        {(Object.keys(LABELS) as Kind[]).map(k => <button key={k} className={kind === k ? 'on' : ''} onClick={() => { if (!running) setKind(k); }}>{LABELS[k]}</button>)}
      </div>
      <p className="note">Distance uses GPS while Ballast is open. You can type a distance if you are on a treadmill or the signal drops.</p>
      <div className="stats">
        <div className="stat"><span>Time</span><b className="neon">{hms(kind === 'hiit' && clock.view ? clock.elapsed : elapsed)}</b></div>
        <div className="stat"><span>Distance</span><b>{formatDist(shownMeters, profile.units)}</b></div>
        <div className="stat"><span>Pace</span><b style={{ fontSize: 16 }}>{paceText(shownMeters, elapsed || 1, profile.units)}</b></div>
      </div>
      {kind === 'ruck' && (
        <div className="card">
          <b>Ruck weight</b>
          <div className="chips">
            {loadChoices(profile, false).map(l => <button key={l.key} className={ruck === l.weight ? 'on' : ''} onClick={() => setRuck(l.weight)}>{l.weight} {profile.units}</button>)}
          </div>
          <div className="field">Or type it<input type="number" value={ruck || ''} onChange={e => setRuck(+e.target.value)} /></div>
        </div>
      )}
      {kind === 'hiit' && !running && !clock.cfg && (
        <div className="card">
          <b>Interval timer</b>
          <div className="chips">
            <button onClick={() => clock.start(clockFor('tabata', 4), 'Tabata')}>Tabata 20/10</button>
            <button onClick={() => clock.start(clockFor('emom', 10), 'EMOM 10')}>EMOM 10</button>
            <button onClick={() => clock.start({ mode: 'tabata', minutes: 10, work: 30, rest: 30, rounds: 10 }, '30/30')}>30/30 × 10</button>
          </div>
        </div>
      )}
      {clock.view && (
        <div className="clockstrip">
          <div><div className="small muted">{clock.label} · {clock.view.sub}</div><b>{clock.view.big}</b></div>
          <span className="grow" />
          {clock.running ? <button className="ghost" onClick={clock.pause}>Pause</button> : <button className="ghost" onClick={clock.resume}>Resume</button>}
        </div>
      )}
      <div className="field">Distance ({profile.units === 'kg' ? 'km' : 'mi'}, optional)<input inputMode="decimal" value={manual} placeholder={gps === 'on' ? 'GPS is tracking' : 'Type a distance'} onChange={e => setManual(e.target.value)} /></div>
      <div className="small muted">{gps === 'on' ? 'GPS on' : gps === 'off' ? 'GPS unavailable. Type the distance.' : 'GPS starts when you do.'}</div>
      <div className="seg" style={{ marginTop: 10 }}>
        {(['low', 'moderate', 'hard'] as const).map(e => <button key={e} className={effort === e ? 'on' : ''} onClick={() => setEffort(e)}>{e}</button>)}
      </div>
      <div className="dock">
        {!started && !clock.cfg && <button className="primary" onClick={begin}>Start</button>}
        {(started || clock.cfg) && (running ? <button className="ghost" onClick={pause}>Pause</button> : started && <button className="ghost" onClick={resume}>Resume</button>)}
        {(started || clock.cfg) && <button className="primary" onClick={finish}>Finish</button>}
      </div>
    </div>
  );
}
