import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useApp } from '../ctx';
import { DATA, buildSession, exById, weekStart } from '../engine';
import { Glyph, IconProfile, Mark, Ring } from '../icons';
import { countWork, loggedBlurb, logsThisWeek, muscleLine, readinessScore, sessionFromPicks } from '../plan';
import { cardioKindOf, discardInProgress, previewStrength } from '../preview';
import { readSettings } from '../settings';
import { TIMING } from '../timing';
import { today as todayDate } from '../today';
import { Sheet } from '../ui';
import { buildWeek, loggedDates, preferredTypesOf, regenerateDay, regenerateRemaining, regenerateWeek, settingsKey, typeLabel, type WeekDayPlan } from '../week';
const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function Train() {
  const { profile, state, today, setToday, run, setRun, week, setWeek, go, route, toast, clock } = useApp();
  const [genOpen, setGenOpen] = useState(false);
  const [feel, setFeel] = useState<'fresh' | 'normal' | 'beat'>('normal');
  const settings = readSettings(profile);
  const [mins, setMins] = useState(settings.sessionMinutes);
  const [kind, setKind] = useState<'full' | 'wod'>('full');
  const date = todayDate();
  const scroller = useRef<HTMLDivElement>(null);
  const [idx, setIdx] = useState(() => Math.max(0, (new Date(date + 'T12:00:00').getDay() + 6) % 7));
  const ready = readinessScore(state, date);
  const doneSet = loggedDates(state);

  useEffect(() => {
    const ws = weekStart(date);
    if (!week || week.weekStart !== ws) setWeek(buildWeek(DATA, profile, state, date));
  }, [date, week, profile, state, setWeek]);
  const snapped = useRef(false);
  useLayoutEffect(() => {
    if (snapped.current) return;
    const el = scroller.current;
    if (!el || el.children.length < 7 || !el.clientWidth) return;
    el.scrollLeft = idx * el.clientWidth;
    snapped.current = true;
  }, [week, idx]);

  const dirty = !!week && week.signature !== settingsKey(profile);
  const day = week?.days[idx];

  function show(i: number) {
    setIdx(i);
    const node = scroller.current?.children[i] as HTMLElement | undefined;
    node?.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' });
  }
  function onScroll() {
    const el = scroller.current;
    if (!el || !el.clientWidth) return;
    const i = Math.round(el.scrollLeft / el.clientWidth);
    if (i >= 0 && i <= 6) setIdx(i);
  }
  function busy() {
    return !!today?.startedAt || !!run;
  }
  function dropLive() {
    const next = discardInProgress(today, week);
    if (next.week) setWeek(next.week);
    setToday(null);
    setRun(null);
    clock.clear();
    return next.week ?? week;
  }
  function openCardio(kind: 'run' | 'jog' | 'ruck' | 'hiit', date?: string) {
    if (run && run.kind === kind && (!date || run.date === date)) { go({ name: 'cardio', kind, date }); return; }
    if (busy() && !confirm('Discard the workout in progress and look at this one? It will not be saved.')) return;
    if (busy()) dropLive();
    go({ name: 'cardio', kind, date });
  }
  function openSession(session: NonNullable<WeekDayPlan['session']>, plannedDate: string, plan?: NonNullable<WeekDayPlan['session']>, origin: 'plan' | 'custom' | 'built' = 'plan') {
    const same = !!today?.startedAt && today.session.date === plannedDate && today.session.dayName === session.dayName;
    if (same) { go({ name: 'active' }); return; }
    if (busy() && !confirm('Discard the workout in progress and look at this one? It will not be saved.')) return;
    let source = session;
    if (busy()) {
      const restored = dropLive();
      source = restored?.days.find(d => d.date === plannedDate)?.session ?? session;
    } else if (run) setRun(null);
    const dated = { ...source, date: plannedDate };
    const base = { ...(plan ?? session), date: plannedDate };
    const draft = previewStrength(dated);
    draft.plan = base;
    draft.readiness = dated.readiness;
    draft.origin = origin;
    setToday(draft);
    go({ name: 'overview' });
  }
  function openDay(d: WeekDayPlan) {
    const log = state.log.find(l => l.date === d.date);
    if (log) { go({ name: 'summary', id: log.id }); return; }
    const cardio = cardioKindOf(d.type);
    if (cardio) { openCardio(cardio, d.date); return; }
    if (d.session) openSession(d.session, d.date);
  }
  function different(d: WeekDayPlan) {
    if (doneSet.has(d.date) || !week) return;
    const types = preferredTypesOf(profile);
    const next = types[(types.indexOf(d.type) + 1 + types.length) % types.length];
    const session = next === 'run' || next === 'jog' || next === 'ruck' ? undefined : buildSession(DATA, profile, state, { date: d.date, readiness: 'normal', minutes: settings.sessionMinutes, kind: next === 'strength' ? 'full' : 'wod', formatId: next === 'strength' ? undefined : next });
    if (session && next !== 'strength') { const label = typeLabel(next); session.dayName = label; }
    setWeek({ ...week, days: week.days.map(x => x.date === d.date ? { ...x, type: next, session, minutes: session?.minutes ?? settings.sessionMinutes } : x) });
    toast({ text: `Switched to ${typeLabel(next)}` });
  }

  const doneCount = logsThisWeek(state, date).length;
  const goal = week?.days.filter(d => !d.rest).length ?? profile.daysPerWeek;

  return (
    <div>
      <div className="top">
        <Mark />
        <h1>This week</h1>
        <span className="grow" />
        <button className="iconbtn" aria-label="Profile" onClick={() => go({ name: 'profile' })}><IconProfile /></button>
      </div>
      <div className="small muted" data-testid="week-count">{doneCount} of {goal} logged</div>
      {week && <button className="linkish" data-testid="regenerate-week" onClick={() => setWeek(regenerateWeek(week, DATA, profile, state))}>Regenerate week</button>}
      <div className="daybar" data-testid="week-bar">
        {week?.days.map((d, i) => (
          <button key={d.date} className={i === idx ? 'sel' : ''} onClick={() => show(i)}>
            {DAY[i].slice(0, 1)}
            <i className={doneSet.has(d.date) && !d.rest ? 'on' : d.rest ? '' : 'left'} />
          </button>
        ))}
      </div>
      {dirty && (
        <button className="runban" onClick={() => week && setWeek(regenerateRemaining(week, DATA, profile, state, date))}>
          <span>Settings changed</span><b>Rebuild open days</b>
        </button>
      )}
      <div className="carousel" data-testid="week-carousel" ref={scroller} onScroll={onScroll}>
        {week?.days.map(d => {
          const logged = doneSet.has(d.date);
          const anchor = d.session?.items.find(i => i.anchor) ?? d.session?.items[0];
          const pat = anchor ? exById(DATA, anchor.exerciseId)?.pattern : d.type === 'ruck' ? 'carry' : 'locomotion';
          const work = d.session ? countWork(d.session) : null;
          return (
            <button key={d.date} className="hero" data-testid={`day-${d.date}`} data-type={d.type} disabled={d.rest}
              onPointerDown={e => { (e.currentTarget as HTMLButtonElement).dataset.x = String(e.clientX); (e.currentTarget as HTMLButtonElement).dataset.moved = ''; }}
              onPointerMove={e => {
                const x = Number((e.currentTarget as HTMLButtonElement).dataset.x || e.clientX);
                if (Math.abs(e.clientX - x) > 12) (e.currentTarget as HTMLButtonElement).dataset.moved = '1';
              }}
              onClick={e => { if ((e.currentTarget as HTMLButtonElement).dataset.moved || d.rest) return; openDay(d); }}>
              <div className="hero-media">
                <span className="badge">{logged ? 'DONE' : d.rest ? 'REST' : d.date === date ? 'TODAY' : typeLabel(d.type).toUpperCase()}</span>
                <Glyph exerciseId={anchor?.exerciseId} pattern={d.rest ? 'core' : pat} size={120} />
              </div>
              <div className="hero-body">
                <h2>{d.rest ? 'Rest' : d.session?.dayName ?? typeLabel(d.type)}</h2>
                <div className="muted">{d.rest ? 'No session planned' : d.session ? muscleLine(d.session) : `${d.minutes} min`}</div>
                {!d.rest && <div className="meta">{logged ? loggedBlurb(state.log.find(l => l.date.slice(0, 10) === d.date), profile.units) : d.session ? `${d.minutes} min · ${work?.exercises} exercises · ${work?.sets} sets` : `${d.minutes} min · ${typeLabel(d.type)}`}</div>}
                {d.note && <div className="small muted">{d.note}</div>}
                {d.session?.why && !logged && <div className="small muted">{d.session.why}</div>}
                {!d.rest && d.date === date && !logged && <div className="ready" data-testid="readiness-label"><Ring value={ready.score} size={42} /><b>{ready.label === 'Already trained' ? 'Ready to train' : ready.label}</b></div>}
              </div>
            </button>
          );
        })}
      </div>
      {day && !day.rest && !doneSet.has(day.date) && (
        <>
          <button className="linkish" style={{ marginTop: 8 }} onClick={() => different(day)}>Something different</button>
          <button className="linkish" data-testid="regenerate-day" onClick={() => week && setWeek(regenerateDay(week, DATA, profile, state, day.date))}>Regenerate</button>
          <div className="h3">Don't want this?</div>
          <button className="alt" onClick={() => go({ name: 'manual', forDate: day.date })}><b>Build your own</b><span className="small muted">Pick muscles and moves. Ballast fills in the rest.</span></button>
          {(state.workouts ?? []).slice(0, 4).map(w => (
            <button key={w.id} className="alt" onClick={() => {
              const session = sessionFromPicks(DATA, profile, state, day.date, w.exerciseIds, w.name);
              openSession(session, day.date, undefined, 'custom');
            }}><b>{w.name}</b><span className="small muted">Saved workout</span></button>
          ))}
        </>
      )}
      {day?.rest && <button className="primary" style={{ marginTop: 12 }} onClick={() => {
        try {
          const session = buildSession(DATA, profile, state, { date: day.date, readiness: 'normal', minutes: settings.sessionMinutes, kind: 'full' });
          openSession(session, day.date, undefined, 'built');
        } catch { toast({ text: 'Add a body weight and a bag in Profile first.' }); }
      }}>Train anyway</button>}
      <div className="scrollpad" />
      <button className="fab" data-testid="fab-add" aria-label="Add workout" onClick={() => go({ name: 'train', sheet: true })}>+</button>
      {route.name === 'train' && route.sheet && (
        <Sheet title={genOpen ? 'Generate' : 'Add'} onClose={() => { setGenOpen(false); go({ name: 'train' }); }}>
          {!genOpen ? (
            <>
              <button className="item" onClick={() => setGenOpen(true)}><b>Generate</b></button>
              <button className="item" onClick={() => openCardio('run')}><b>Run</b></button>
              <button className="item" onClick={() => openCardio('ruck')}><b>Ruck</b></button>
              <button className="item" onClick={() => openCardio('hiit')}><b>Intervals</b></button>
              <button className="item" onClick={() => go({ name: 'manual', forDate: day?.date })}><b>Build</b></button>
            </>
          ) : (
            <div>
              <div className="field">How do you feel?
                <div className="seg">{(['fresh', 'normal', 'beat'] as const).map(f => <button key={f} className={feel === f ? 'on' : ''} onClick={() => setFeel(f)}>{f === 'beat' ? 'Beat up' : f[0].toUpperCase() + f.slice(1)}</button>)}</div>
              </div>
              <div className="field">Duration
                <div className="seg">{TIMING.durationOptions.map(m => <button key={m} type="button" className={mins === m ? 'on' : ''} onClick={() => setMins(m)}>{m} min</button>)}</div>
              </div>
              <div className="seg">{(['full', 'wod'] as const).map(k => <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{k === 'full' ? 'Full session' : 'Conditioning'}</button>)}</div>
              <button className="primary" style={{ marginTop: 12 }} onClick={() => {
                try {
                  const when = day?.date ?? date;
                  const session = buildSession(DATA, profile, state, { date: when, readiness: feel, minutes: mins, kind });
                  const plan = feel === 'normal' ? session : buildSession(DATA, profile, state, { date: when, readiness: 'normal', minutes: mins, kind });
                  openSession(session, when, plan, 'built');
                } catch { toast({ text: 'Add a body weight and a bag in Profile first.' }); }
              }}>Build workout</button>
            </div>
          )}
        </Sheet>
      )}
    </div>
  );
}
