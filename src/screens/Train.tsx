import { useMemo, useState } from 'react';
import { useApp } from '../ctx';
import { DATA, buildSession, clockFor, exById, type Readiness, type Session, type SessionKind } from '../engine';
import { Glyph, IconGear, Mark, Ring } from '../icons';
import { countWork, muscleLine, readinessScore, trainedDays } from '../plan';
import { today as todayDate, type RunKind } from '../today';
import { Sheet } from '../ui';

function safeSession(fn: () => Session): Session | null {
  try { return fn(); } catch { return null; }
}

export function Train() {
  const { profile, state, today, setToday, run, setRun, go, route, clock } = useApp();
  const [genOpen, setGenOpen] = useState(false);
  const date = todayDate();
  const [feel, setFeel] = useState<Readiness>('normal');
  const [mins, setMins] = useState(profile.sessionMinutes);
  const [kind, setKind] = useState<SessionKind>('full');
  const ready = readinessScore(state, date);
  const goal = Math.max(1, profile.daysPerWeek || 1);
  const done = Math.min(goal, trainedDays(state, date));
  const options = useMemo(() => {
    const full = safeSession(() => buildSession(DATA, profile, state, { date, readiness: 'normal', minutes: profile.sessionMinutes, kind: 'full' }));
    const wod = safeSession(() => buildSession(DATA, profile, state, { date, readiness: 'normal', minutes: Math.min(30, profile.sessionMinutes), kind: 'wod' }));
    const short = safeSession(() => buildSession(DATA, profile, state, { date, readiness: 'fresh', minutes: Math.min(25, profile.sessionMinutes), kind: 'full' }));
    const list = [full, wod, short].filter((s): s is Session => !!s);
    const seen = new Set<string>();
    return list.filter(s => {
      const id = `${s.kind}|${s.dayName}|${s.minutes}|${s.items.map(i => i.exerciseId).join()}`;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }, [profile, state, date]);
  const resume = !!(today?.startedAt && today.session.date === date);
  const hero = resume ? today.session : options[0];

  function open(session: Session) {
    if (resume && session !== today?.session) {
      if (!confirm('Replace the workout that is already in progress?')) return;
    }
    if (!(resume && session === today?.session)) {
      setToday({ session, results: {}, extraExclude: [], readiness: session.readiness, minutes: session.minutes, kind: session.kind, marks: {}, notes: {} });
    }
    go(resume && session === today?.session ? { name: 'active' } : { name: 'overview' });
  }

  function begin(kind: RunKind) {
    if (run) { go({ name: 'cardio' }); return; }
    const ruck = profile.bags.find(b => b.weight > 0)?.weight ?? 0;
    setRun({ kind, startedAt: Date.now(), pausedAcc: 0, pauseAt: null, meters: 0, ruck, effort: 'moderate', manual: '' });
    if (kind === 'hiit') clock.start(clockFor('tabata', 4), 'Tabata');
    go({ name: 'cardio' });
  }

  function generate() {
    const session = safeSession(() => buildSession(DATA, profile, state, { date, readiness: feel, minutes: Math.max(15, mins || profile.sessionMinutes), kind }));
    if (!session) return;
    if (resume && !confirm('Replace the workout that is already in progress?')) return;
    setToday({ session, results: {}, extraExclude: [], readiness: feel, minutes: session.minutes, kind, marks: {}, notes: {} });
    go({ name: 'overview' });
  }

  return (
    <div>
      <div className="top">
        <Mark />
        <h1>This week</h1>
        <span className="grow" />
        <button className="iconbtn" aria-label="Profile" onClick={() => go({ name: 'profile' })}><IconGear /></button>
      </div>
      <div className="week" data-testid="week-bar">
        <div className="label"><span>{done} of {goal} completed this week</span></div>
        <div className="segs">{Array.from({ length: goal }, (_, i) => <i key={i} className={i < done ? 'on' : ''} />)}</div>
      </div>
      {!hero && <div className="card"><p>Add a body weight and at least one sandbag in Profile, then Ballast can build a session.</p><button className="primary" onClick={() => go({ name: 'profile' })}>Open profile</button></div>}
      {hero && (
        <div className="carousel">
          {[hero].map(s => {
            const anchor = s.items.find(i => i.anchor) ?? s.items[0];
            const pat = anchor ? exById(DATA, anchor.exerciseId)?.pattern : 'squat';
            const work = countWork(s);
            return (
              <button key={`${s.kind}-${s.dayName}-${s.minutes}`} className="hero" onClick={() => open(s)}>
                <div className="hero-media">
                  <span className="badge">{resume && s === hero ? 'IN PROGRESS' : 'NEXT WORKOUT'}</span>
                  <Glyph pattern={pat} size={96} />
                </div>
                <div className="hero-body">
                  <h2>{s.dayName}</h2>
                  <div className="muted">{muscleLine(s)}</div>
                  <div className="meta">{s.minutes} min · {work.exercises} exercises · {work.sets} sets{s.deload ? ' · deload' : ''}</div>
                  <div className="ready"><Ring value={ready.score} size={42} /><div><b>{ready.label}</b><div className="small muted">{DATA.programs.find(p => p.id === s.programId)?.name} · {s.blockName}</div></div></div>
                </div>
              </button>
            );
          })}
        </div>
      )}
      {!!options.length && <div className="h3">Feeling like something different?</div>}
      {options.filter(s => s !== hero).map(s => {
        const anchor = s.items.find(i => i.anchor) ?? s.items[0];
        const pat = anchor ? exById(DATA, anchor.exerciseId)?.pattern : 'complex';
        const work = countWork(s);
        return (
          <button key={`alt-${s.kind}-${s.minutes}`} className="alt" onClick={() => open(s)}>
            <Glyph pattern={pat} size={52} />
            <div><b>{s.kind === 'wod' ? 'Conditioning' : s.dayName}</b><span className="small muted">{muscleLine(s, 3)} · {work.exercises} exercises · {s.minutes} min</span></div>
          </button>
        );
      })}
      <button className="fab" data-testid="fab-add" aria-label="Add workout" onClick={() => go({ name: 'train', sheet: true })}>+</button>
      {route.name === 'train' && route.sheet && (
        <Sheet title={genOpen ? 'Generate' : 'Add'} onClose={() => { setGenOpen(false); go({ name: 'train' }); }}>
          {!genOpen ? (
            <>
              <button className="item" onClick={() => setGenOpen(true)}><b>Generate</b></button>
              <button className="item" onClick={() => begin('run')}><b>Run</b></button>
              <button className="item" onClick={() => begin('ruck')}><b>Ruck</b></button>
              <button className="item" onClick={() => begin('hiit')}><b>Intervals</b></button>
              <button className="item" onClick={() => go({ name: 'manual' })}><b>Build</b></button>
            </>
          ) : (
          <div id="gen">
            <div className="field">How do you feel?
              <div className="seg">{(['fresh', 'normal', 'beat'] as const).map(f => <button key={f} className={feel === f ? 'on' : ''} onClick={() => setFeel(f)}>{f === 'beat' ? 'Beat up' : f[0].toUpperCase() + f.slice(1)}</button>)}</div>
            </div>
            <div className="field">Minutes<input className="num" inputMode="numeric" type="number" value={mins} onChange={e => setMins(+e.target.value)} /></div>
            <div className="seg">{(['full', 'wod'] as const).map(k => <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{k === 'full' ? 'Full session' : 'Conditioning'}</button>)}</div>
            <button className="primary" style={{ marginTop: 12 }} onClick={generate}>Build workout</button>
          </div>
          )}
        </Sheet>
      )}
    </div>
  );
}
