import { useState } from 'react';
import { useApp } from '../ctx';
import { elapsedSeconds, metconScore, type LogEntry, type Rating } from '../engine';
import { HeartRateNote, rememberHealth } from '../health-connect';
import { recordLoggedWorkout } from '../logbook';
import { LogMenu } from '../LogMenu';
import { IconBack, Mark } from '../icons';
import { clampSessionDate, fmtElapsed, friendlyDate, hms, kcalFor, loggedReps, resultsFrom, tally, xpFor } from '../plan';
import { applyOverallEffort, countsAsTraining } from '../track';
import { newId, today as todayDate } from '../today';

export function Save() {
  const { today, setToday, profile, state, setState, go, clock } = useApp();
  const [name, setName] = useState(today?.session.dayName ?? 'Workout');
  const [mins, setMins] = useState(() => {
    if (!today?.startedAt) return Math.max(1, today?.minutes ?? 1);
    return Math.max(1, Math.round(elapsedSeconds(today.startedAt, Date.now(), today.sessionPauseAt ?? null, today.sessionPausedAcc ?? 0) / 60));
  });
  const [editedTime, setEditedTime] = useState(false);
  const [date, setDate] = useState(() => clampSessionDate(today?.session.date, todayDate()));
  const [fav, setFav] = useState(false);
  const [effort, setEffort] = useState<Rating>('right');
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  if (!today) return <div className="empty">This workout is already saved. <button className="linkish" onClick={() => go({ name: 'summary' })}>See the summary</button></div>;
  const stats = tally(today.session, today.marks);
  const score = (clock.cfg ? metconScore(clock.cfg, clock.elapsed, clock.rounds, clock.extra) : null) || today.score || (today.rounds ? `${today.rounds} rounds` : undefined);
  const trained = countsAsTraining(stats.logged, clock.rounds || today.rounds || 0, clock.extra);
  const lived = today.startedAt ? elapsedSeconds(today.startedAt, Date.now(), today.sessionPauseAt ?? null, today.sessionPausedAcc ?? 0) : (today.minutes ?? 1) * 60;
  const seconds = editedTime ? Math.max(1, mins * 60) : Math.max(1, Math.round(lived));
  const savedMinutes = Math.max(1, Math.round(seconds / 60));
  const kcal = kcalFor(savedMinutes, profile.bodyweight, profile.units, 'strength');

  function save() {
    if (!trained && !confirmEmpty) { setConfirmEmpty(true); return; }
    const results = applyOverallEffort(resultsFrom(today!.session, today!.marks ?? {}, today!.results), effort);
    const xp = xpFor(Math.max(stats.logged, clock.rounds || today!.rounds || 0), stats.volume, savedMinutes);
    const id = newId();
    const session = { ...today!.session, dayName: name.trim() || 'Workout', nameLocked: true, date, minutes: savedMinutes };
    const note = Object.entries(today!.notes ?? {}).filter(([, v]) => v.trim()).map(([id, v]) => {
      const named = session.items.find(i => i.exerciseId === id)?.name ?? id;
      return `${named}: ${v.trim()}`;
    }).join('\n');
    const entry: LogEntry = {
      id, date, kind: 'session', session, results, title: session.dayName, volume: stats.volume, kcal, xp, seconds, sets: Math.max(stats.logged, clock.rounds || today!.rounds || 0),
      finisherScore: score, note: note || undefined,
    };
    const recorded = recordLoggedWorkout(profile, state, entry);
    const workouts = fav
      ? [...(recorded.workouts ?? []), { id: newId(), name: session.dayName, exerciseIds: session.items.map(i => i.exerciseId), created: date }]
      : recorded.workouts;
    setState({ ...recorded, workouts });
    rememberHealth((savedId, health) => setState(s => ({ ...s, log: s.log.map(l => l.id === savedId ? { ...l, health } : l) })), entry, profile);
    setToday(null);
    clock.clear();
    go({ name: 'summary', id });
  }

  return (
    <div>
      <div className="top"><button className="back" aria-label="Back" onClick={() => go({ name: 'active' })}><IconBack /></button><h1>Save workout</h1></div>
      <div className="field">How hard was it?
        <div className="seg">{(['easy', 'right', 'hard'] as const).map(r => <button key={r} className={effort === r ? 'on' : ''} onClick={() => setEffort(r)}>{r[0].toUpperCase() + r.slice(1)}</button>)}</div>
      </div>
      <div className="field">Name<input value={name} onChange={e => setName(e.target.value)} /></div>
      <div className="field">Duration (minutes)<input type="number" value={editedTime ? mins : savedMinutes} onChange={e => { setEditedTime(true); setMins(Math.max(1, +e.target.value || 1)); }} /></div>
      <p className="small muted">Elapsed {fmtElapsed(seconds)}</p>
      <div className="field">Date<input type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
      <div className="stats">
        <div className="stat"><span>Energy</span><b>{kcal} kcal</b></div>
        <div className="stat"><span>Volume</span><b>{stats.volume.toLocaleString('en-US')} {profile.units}</b></div>
        <div className="stat"><span>Sets</span><b>{stats.logged}</b></div>
      </div>
      <div className="card">
        <label className="between">Save as favourite<input className="checky" type="checkbox" checked={fav} onChange={e => setFav(e.target.checked)} /></label>
      </div>
      {score && <p className="note">Score {score}</p>}
      {confirmEmpty && <p className="warn">No sets or rounds logged. Saving this won't move your training forward.</p>}
      <button className="primary" data-testid="save-workout" onClick={save}>{confirmEmpty ? 'Save anyway' : 'Save'}</button>
    </div>
  );
}

export function Summary() {
  const { state, setState, profile, route, go, toast } = useApp();
  const id = route.name === 'summary' ? route.id : undefined;
  const entry = state.log.find(l => l.id === id) ?? [...state.log].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))[0];
  if (!entry) return <div className="empty">No workouts saved yet.</div>;
  const title = entry.title || entry.session?.dayName || entry.offplan?.type || 'Workout';
  const seconds = entry.seconds ?? (entry.offplan?.minutes ?? entry.session?.minutes ?? 0) * 60;
  const volume = entry.volume ?? 0;
  const kcal = entry.kcal ?? entry.offplan?.kcal ?? 0;
  const sets = entry.sets ?? entry.results?.reduce((a, r) => a + (r.repsDone?.length || 0), 0) ?? 0;
  const xp = entry.xp ?? 0;

  async function addPhoto(file: File) {
    try {
      const bmp = await createImageBitmap(file);
      let edge = 640;
      let quality = 0.62;
      let url = '';
      for (let i = 0; i < 5; i++) {
        const scale = Math.min(1, edge / Math.max(bmp.width, bmp.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(bmp.width * scale));
        canvas.height = Math.max(1, Math.round(bmp.height * scale));
        canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
        url = canvas.toDataURL('image/jpeg', quality);
        if (url.length < 90000) break;
        edge = Math.round(edge * 0.72);
        quality = Math.max(0.4, quality - 0.08);
      }
      setState(s => ({ ...s, log: s.log.map(l => l.id === entry.id ? { ...l, photo: url } : l) }));
    } catch {
      toast({ text: 'Storage full. Export your data from Profile.' });
    }
  }

  const loggedRows = (entry.session?.items ?? []).map(i => {
    const res = entry.results?.find(r => r.exerciseId === i.exerciseId);
    const reps = loggedReps(res?.repsDone);
    if (!reps) return null;
    const same = reps.every(n => n === reps[0]);
    const line = i.load?.weight && same
      ? (reps.length > 1 ? `${reps.length} × ${reps[0]} × ${i.load.weight} ${profile.units}` : `${reps[0]} × ${i.load.weight} ${profile.units}`)
      : reps.join('-');
    return { id: i.exerciseId, name: i.name, line };
  }).filter((row): row is { id: string; name: string; line: string } => !!row);
  const highlight = entry.finisherScore && entry.finisherScore !== 'Unfinished'
    ? entry.finisherScore
    : loggedRows[0] ? `${loggedRows[0].name} · ${loggedRows[0].line}` : fmtElapsed(seconds);
  return (
    <div>
      <div className="top"><Mark /><div><div className="small muted">{profile.name || 'Ballast'}</div><h1 style={{ fontSize: 28 }}>{title}</h1></div><span className="grow" /><LogMenu id={entry.id} title={title} onDeleted={() => go({ name: 'train' })} /></div>
      <div className="card summarycard">
        <div className="small muted">{friendlyDate(entry.date)}</div>
        <p className="highlight">{highlight}</p>
        <div className="muted kbd" data-testid="summary-time">{fmtElapsed(seconds)}</div>
        <div className="stats" style={{ marginTop: 12 }}>
          {volume > 0 && <div className="stat"><span>Volume</span><b>{volume.toLocaleString('en-US')} {profile.units}</b></div>}
          {kcal > 0 && <div className="stat"><span>Energy</span><b>{kcal} kcal</b></div>}
          <div className="stat"><span>{entry.kind === 'offplan' || (entry.seconds != null && entry.seconds < 60) ? 'Time' : 'Sets'}</span><b>{entry.kind === 'offplan' || (entry.seconds != null && entry.seconds < 60) ? fmtElapsed(entry.seconds ?? 0) : sets}</b></div>
          {xp > 0 && <div className="stat"><span>XP</span><b>{xp}</b></div>}
        </div>
      </div>
      {entry.distanceM ? <p className="meta">{(entry.distanceM / (profile.units === 'kg' ? 1000 : 1609.344)).toFixed(2)} {profile.units === 'kg' ? 'km' : 'mi'}{entry.offplan?.ruck ? ` · ruck ${entry.offplan.ruck} ${profile.units}` : ''}</p> : null}
      <HeartRateNote health={entry.health} />
      {entry.photo && <img className="shot" alt="" src={entry.photo} />}
      <label className="chip" style={{ display: 'inline-block', marginTop: 8 }}>Add photo<input hidden type="file" accept="image/*" onChange={e => { const f = e.target.files?.[0]; if (f) addPhoto(f); }} /></label>
      {entry.session?.finisher && <p className="note">Finisher · {entry.session.finisher.formatId} · {entry.session.finisher.minutes} min</p>}
      {loggedRows.length > 0 && <div className="h3">Exercises</div>}
      {loggedRows.map(row => (
        <div key={row.id} className="between" style={{ padding: '8px 0', borderTop: '1px solid #222' }}><b className="ename">{row.name}</b><span className="muted">{row.line}</span></div>
      ))}
      {entry.finisherScore && entry.finisherScore !== highlight && <p className="note">Score {entry.finisherScore}</p>}
      {entry.note && <p className="note" data-testid="summary-notes">{entry.note}</p>}
      <div className="dock">
        <button className="ghost" onClick={() => go({ name: 'share', id: entry.id })}>Share</button>
        <button className="primary" onClick={() => go({ name: 'train' })}>Done</button>
      </div>
    </div>
  );
}

export function Share() {
  const { state, profile, route, back } = useApp();
  const id = route.name === 'share' ? route.id : undefined;
  const entry = state.log.find(l => l.id === id) ?? state.log[state.log.length - 1];
  if (!entry) return <div className="empty">Nothing to share yet.</div>;
  const title = entry.title || entry.session?.dayName || entry.offplan?.type || 'Workout';
  const seconds = entry.seconds ?? (entry.session?.minutes ?? entry.offplan?.minutes ?? 0) * 60;
  const sets = entry.sets ?? entry.results?.reduce((a, r) => a + (r.repsDone?.length || 0), 0) ?? 0;

  async function shareImage() {
    const canvas = document.createElement('canvas');
    canvas.width = 1080; canvas.height = 1920;
    const g = canvas.getContext('2d')!;
    g.fillStyle = '#000'; g.fillRect(0, 0, 1080, 1920);
    g.fillStyle = '#00d4ff'; g.fillRect(80, 120, 96, 96);
    g.fillStyle = '#111'; g.font = '700 28px sans-serif'; g.fillText('B', 112, 180);
    g.fillStyle = '#fff'; g.font = '700 42px sans-serif'; g.fillText('BALLAST', 200, 180);
    g.font = '800 84px sans-serif'; g.fillText(title.slice(0, 22), 80, 420);
    g.fillStyle = '#00d4ff'; g.font = '800 64px sans-serif';
    g.fillText(hms(seconds), 80, 560);
    g.fillStyle = '#fff'; g.font = '700 40px sans-serif';
    const lines = [
      `Volume  ${(entry.volume ?? 0).toLocaleString('en-US')} ${profile.units}`,
      `Energy  ${entry.kcal ?? 0} kcal`,
      `Sets  ${sets}`,
      `XP  ${entry.xp ?? 0}`,
    ];
    lines.forEach((line, i) => g.fillText(line, 80, 720 + i * 80));
    g.fillStyle = '#8e8e93'; g.font = '500 32px sans-serif';
    (entry.session?.items ?? []).slice(0, 8).forEach((item, i) => g.fillText(item.name, 80, 1120 + i * 52));
    const blob: Blob | null = await new Promise(res => canvas.toBlob(res, 'image/png'));
    if (!blob) return;
    const file = new File([blob], 'ballast.png', { type: 'image/png' });
    if (navigator.share && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'Ballast' }); return; } catch { /* dismissed or unsupported */ }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'ballast-workout.png'; a.click();
  }

  return (
    <div>
      <div className="top"><button className="back" aria-label="Back" onClick={back}><IconBack /></button><h1>Share</h1></div>
      <div className="sharecard">
        <div className="row"><Mark /><b>Ballast</b></div>
        <div className="small muted">{entry.date}</div>
        <h2>{title}</h2>
        <div className="big neon">{hms(seconds)}</div>
        <div>{(entry.volume ?? 0).toLocaleString('en-US')} {profile.units} · {entry.kcal ?? 0} kcal · {sets} set{sets === 1 ? '' : 's'} · {entry.xp ?? 0} XP</div>
        <div className="note">{(entry.session?.items ?? []).slice(0, 6).map(i => i.name).join(' · ')}</div>
      </div>
      <button className="primary" style={{ marginTop: 16 }} onClick={shareImage}>Share image</button>
    </div>
  );
}
