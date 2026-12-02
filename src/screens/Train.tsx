import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useApp } from '../ctx';
import { DATA, buildSession, exById, weekStart, type LogEntry } from '../engine';
import { IconDots, IconGenerate, IconPlus, IconProfile, IconRuck, IconRun, IconShare, IconTimer, Mark } from '../icons';
import { countWork, loggedBlurb, muscleLine, readinessScore } from '../plan';
import { MoveThumb, moveClip } from '../move';
import { thumbUrl } from '../demo';
import { ConfirmDialog, Sheet } from '../ui';
import { cardioKindOf, discardInProgress, previewStrength } from '../preview';
import { readSettings } from '../settings';
import { TIMING } from '../timing';
import { today as todayDate } from '../today';
import { dayTile } from '../logbook';
import { dayHeading, workoutName } from '../names';
import { buildWeek, legWarning, loggedDates, moveOpenDay, preferredTypesOf, regenerateDay, regenerateRemaining, regenerateWeek, resizeDay, skipDay, settingsKey, workoutShareText, typeLabel, type WeekDayPlan, type WeekPlan } from '../week';
const DAY = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const CARDIO_DAY = new Set(['run', 'jog', 'ruck', 'intervals', 'hiit']);

function focusDay(week: WeekPlan, date: string, logs: number) {
  const fresh = logs === 0;
  const todayI = Math.max(0, week.days.findIndex(d => d.date === date));
  const order = Array.from({ length: 7 }, (_, n) => week.days[(todayI + n) % 7]);
  const pick = order.find(d => !d.rest && (!fresh || !CARDIO_DAY.has(d.type))) ?? order.find(d => !d.rest);
  return pick ? week.days.indexOf(pick) : todayI;
}

function plannedLog(state: { log: LogEntry[] }, date: string) {
  return state.log.find(l => l.date.slice(0, 10) === date && l.kind === 'session' && (l.seconds == null || l.seconds >= 60));
}

export function Train() {
  const { profile, state, today, setToday, run, setRun, week, setWeek, go, route, toast, clock } = useApp();
  const [genOpen, setGenOpen] = useState(false);
  const [weekMenu, setWeekMenu] = useState(false);
  const [reorder, setReorder] = useState(false);
  const [confirmWeek, setConfirmWeek] = useState(false);
  const [dayMenu, setDayMenu] = useState<string | null>(null);
  const [durationFor, setDurationFor] = useState<string | null>(null);
  const [ask, setAsk] = useState<null | { body: string; run: () => void }>(null);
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
    const el = scroller.current;
    if (!week || snapped.current || !el || el.children.length < 7 || !el.clientWidth) return;
    const next = focusDay(week, date, state.log.length);
    setIdx(next);
    const node = el.children[next] as HTMLElement | undefined;
    el.scrollLeft = node?.offsetLeft ?? 0;
    snapped.current = true;
  }, [week, date, state.log.length]);

  const dirty = !!week && week.signature !== settingsKey(profile);
  const day = week?.days[idx];

  function show(i: number) {
    setIdx(i);
    const node = scroller.current?.children[i] as HTMLElement | undefined;
    node?.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' });
  }
  function onScroll() {
    const el = scroller.current;
    if (!el) return;
    const children = [...el.children] as HTMLElement[];
    const mid = el.scrollLeft + el.clientWidth / 2;
    let best = 0;
    let bestDist = Infinity;
    children.forEach((child, i) => {
      const center = child.offsetLeft + child.offsetWidth / 2;
      const dist = Math.abs(center - mid);
      if (dist < bestDist) { bestDist = dist; best = i; }
    });
    if (best >= 0 && best <= 6) setIdx(best);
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
    const goThere = () => { if (busy()) dropLive(); go({ name: 'cardio', kind, date }); };
    if (busy()) { setAsk({ body: 'Discard the workout in progress and look at this one? It will not be saved.', run: goThere }); return; }
    goThere();
  }
  function openSession(session: NonNullable<WeekDayPlan['session']>, plannedDate: string, plan?: NonNullable<WeekDayPlan['session']>, origin: 'plan' | 'custom' | 'built' = 'plan', discard = false) {
    const same = !!today?.startedAt && today.session.date === plannedDate && today.session.dayName === session.dayName;
    if (same) { go({ name: 'active' }); return; }
    if (busy() && !discard) {
      setAsk({ body: 'Discard the workout in progress and look at this one? It will not be saved.', run: () => openSession(session, plannedDate, plan, origin, true) });
      return;
    }
    let source = session;
    if (discard || busy()) {
      const restored = dropLive();
      source = restored?.days.find(d => d.date === plannedDate)?.session ?? session;
    }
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
    const log = plannedLog(state, d.date);
    if (log && doneSet.has(d.date)) { go({ name: 'summary', id: log.id }); return; }
    const cardio = cardioKindOf(d.type);
    if (cardio) { openCardio(cardio, d.date); return; }
    if (d.session) openSession(d.session, d.date);
  }
  function different(d: WeekDayPlan) {
    if (doneSet.has(d.date) || !week) return;
    const types = preferredTypesOf(profile);
    const next = types[(types.indexOf(d.type) + 1 + types.length) % types.length];
    const session = next === 'run' || next === 'jog' || next === 'ruck' ? undefined : buildSession(DATA, profile, state, { date: d.date, readiness: 'normal', minutes: settings.sessionMinutes, kind: next === 'strength' ? 'full' : 'wod', formatId: next === 'strength' ? undefined : next });
    if (session && !session.nameLocked) session.dayName = workoutName(session, Date.now(), profile.programId);
    setWeek({ ...week, days: week.days.map(x => x.date === d.date ? { ...x, type: next, session, minutes: session?.minutes ?? settings.sessionMinutes } : x) });
    toast({ text: `Switched to ${typeLabel(next)}` });
  }

  const doneCount = week?.days.filter(d => !d.rest && doneSet.has(d.date)).length ?? 0;
  const goal = week?.days.filter(d => !d.rest).length ?? profile.daysPerWeek;
  const menuDay = week?.days.find(d => d.date === dayMenu);
  const menuLogged = !!menuDay && doneSet.has(menuDay.date);
  const menuStarted = !!menuDay && !!today?.startedAt && today.session.date === menuDay.date;

  async function shareDay(d: WeekDayPlan) {
    const text = workoutShareText(d);
    const title = dayHeading(d, profile.programId);
    if (navigator.share) {
      try { await navigator.share({ title, text }); setDayMenu(null); return; } catch { setDayMenu(null); return; }
    }
    try { await navigator.clipboard.writeText(text); toast({ text: 'Workout copied' }); } catch { toast({ text: text }); }
    setDayMenu(null);
  }

  return (
    <div>
      <div className="top">
        <Mark />
        <h1>This Week</h1>
        <span className="grow" />
        <button className="iconbtn" aria-label="Profile" onClick={() => go({ name: 'profile' })}><IconProfile /></button>
        <button className="iconbtn" data-testid="week-menu" aria-label="Week menu" onClick={() => setWeekMenu(true)}><IconDots /></button>
      </div>
      <div className="week" data-testid="week-count">
        <div className="label"><span>{doneCount} of {goal} done</span></div>
      </div>
      <div className="daybar" data-testid="week-bar">
        {week?.days.map((d, i) => (
          <button key={d.date} className={i === idx ? 'sel' : ''} onClick={() => show(i)}>
            {DAY[i]}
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
          const status = d.rest ? 'rest' : dayTile(d.date, date, logged);
          const anchor = d.session?.items.find(i => i.anchor) ?? d.session?.items[0];
          const pat = anchor ? exById(DATA, anchor.exerciseId)?.pattern : d.type === 'ruck' ? 'carry' : 'locomotion';
          const work = d.session ? countWork(d.session) : null;
          const started = !!today?.startedAt && today.session.date === d.date;
          const clip = moveClip(anchor?.exerciseId);
          const saved = plannedLog(state, d.date);
          const title = logged && saved ? (saved.title || saved.session?.dayName || dayHeading(d, profile.programId)) : dayHeading(d, profile.programId);
          return (
            <div key={d.date} className={`hero ${d.rest ? 'rest' : 'feature'}`} data-testid={`day-${d.date}`} data-type={d.type} data-rest={d.rest ? '1' : undefined} role="button" tabIndex={d.rest ? -1 : 0}
              onPointerDown={e => { if ((e.target as HTMLElement).closest('.tilemenu, .startbtn')) return; (e.currentTarget as HTMLDivElement).dataset.x = String(e.clientX); (e.currentTarget as HTMLDivElement).dataset.moved = ''; }}
              onPointerUp={e => {
                const x = Number((e.currentTarget as HTMLDivElement).dataset.x || e.clientX);
                if (Math.abs(e.clientX - x) > 48) (e.currentTarget as HTMLDivElement).dataset.moved = '1';
              }}
              onClick={e => { if ((e.target as HTMLElement).closest('.tilemenu, .startbtn') || (e.currentTarget as HTMLDivElement).dataset.moved || d.rest) return; openDay(d); }}>
              <div className="hero-media" style={clip ? { backgroundImage: `url(${thumbUrl(clip.id)})` } : undefined}>
                <span className="badge">{status === 'done' ? 'DONE' : status === 'rest' ? 'REST' : status === 'missed' ? 'MISSED' : d.date === date ? 'TODAY' : typeLabel(d.type).toUpperCase()}</span>
                {!d.rest && (logged || !started) && (
                  <button className="tilemenu" data-testid={`day-menu-${d.date}`} aria-label="Workout options" onClick={e => { e.stopPropagation(); setDayMenu(d.date); }}><IconDots /></button>
                )}
                {!clip && <MoveThumb exerciseId={anchor?.exerciseId} pattern={d.rest ? 'core' : pat} name={anchor?.name} size={96} />}
                <div className="hero-copy">
                  <h2>{title}</h2>
                  {!d.rest && !logged && d.date === date && <div className="ready" data-testid="readiness-label"><b>{ready.label === 'Already trained' ? 'Ready' : ready.label}</b></div>}
                  {(status === 'start' || status === 'missed') && <button className="primary startbtn" onClick={e => { e.stopPropagation(); openDay(d); }}>{started ? 'Resume' : 'Start'}</button>}
                </div>
              </div>
              {!d.rest && <div className="hero-body">
                <div className="muted">{d.session ? muscleLine(d.session) : `${d.minutes} min`}</div>
                <div className="meta">{logged ? loggedBlurb(plannedLog(state, d.date), profile.units) : work ? `${d.minutes} min · ${work.exercises} exercises${work.warm ? ' + warm-up' : ''} · ${work.sets} sets` : `${d.minutes} min · ${typeLabel(d.type)}`}</div>
                {d.note && <div className="small muted">{d.note}</div>}
              </div>}
            </div>
          );
        })}
      </div>
      {day && !day.rest && !doneSet.has(day.date) && (
        <button className="alt" style={{ marginTop: 8 }} onClick={() => go({ name: 'train', sheet: true })}>
          <b>Change this workout</b>
          <span className="small muted">Generate a different session, or build your own.</span>
        </button>
      )}
      {day?.rest && <button className="primary" style={{ marginTop: 12 }} onClick={() => {
        try {
          const session = buildSession(DATA, profile, state, { date: day.date, readiness: 'normal', minutes: settings.sessionMinutes, kind: 'full' });
          openSession(session, day.date, undefined, 'built');
        } catch { toast({ text: 'Add a body weight and a bag in Profile first.' }); }
      }}>Train anyway</button>}
      {weekMenu && (
        <Sheet title="This Week" onClose={() => setWeekMenu(false)}>
          <button className="opt" data-testid="reorder-workouts" onClick={() => { setWeekMenu(false); setReorder(true); }}>
            <span className="opticon" aria-hidden>↕</span>
            <span className="mid"><b>Reorder workouts</b><span className="small muted">Move open days. Finished days stay put.</span></span>
            <span aria-hidden>›</span>
          </button>
          <button className="opt" data-testid="regenerate-week" onClick={() => { setWeekMenu(false); setConfirmWeek(true); }}>
            <span className="opticon" aria-hidden>↻</span>
            <span className="mid"><b>Regenerate week</b><span className="small muted">New exercises for every open day.</span></span>
            <span aria-hidden>›</span>
          </button>
        </Sheet>
      )}
      {reorder && week && (
        <Sheet title="Reorder workouts" subtitle="Finished days stay locked." onClose={() => setReorder(false)}>
          {week.days.filter(d => !d.rest).map(d => {
            const locked = doneSet.has(d.date);
            return (
              <div key={d.date} className="opt" data-testid={locked ? `reorder-locked-${d.date}` : `reorder-${d.date}`}>
                <span className="mid"><b>{DAY[d.weekday]}</b><span className="small muted">{locked ? 'Finished' : dayHeading(d, profile.programId)}</span></span>
                {!locked && d.date >= date && (
                  <span className="row">
                    <button className="iconbtn" data-testid={`move-up-${d.date}`} aria-label={`Move ${DAY[d.weekday]} earlier`} onClick={() => { const next = moveOpenDay(week, d.date, -1, doneSet); setWeek(next.week); if (next.warning) toast({ text: next.warning }); }}>↑</button>
                    <button className="iconbtn" data-testid={`move-down-${d.date}`} aria-label={`Move ${DAY[d.weekday]} later`} onClick={() => { const next = moveOpenDay(week, d.date, 1, doneSet); setWeek(next.week); if (next.warning) toast({ text: next.warning }); }}>↓</button>
                  </span>
                )}
              </div>
            );
          })}
          {legWarning(week.days) && <p className="note" data-testid="leg-warning">{legWarning(week.days)}</p>}
        </Sheet>
      )}
      {confirmWeek && (
        <>
          <button className="backdrop" aria-label="Close" onClick={() => setConfirmWeek(false)} />
          <div className="modal" role="dialog" aria-label="Regenerate this week?">
            <h2>Regenerate this week?</h2>
            <p className="note">Open days get new exercises and formats. Finished days stay as they are.</p>
            <div className="actions">
              <button className="ghost" onClick={() => setConfirmWeek(false)}>Cancel</button>
              <button className="primary" data-testid="confirm-regenerate" onClick={() => {
                if (week) setWeek(regenerateWeek(week, DATA, profile, state));
                setConfirmWeek(false);
                toast({ text: 'Week regenerated' });
              }}>Regenerate</button>
            </div>
          </div>
        </>
      )}
      {menuDay && (
        <Sheet title="Workout options" subtitle="Choose what you want to do with this workout." onClose={() => { setDayMenu(null); setDurationFor(null); }}>
          {menuLogged || menuStarted ? (
            <button className="opt" data-testid="view-workout" onClick={() => { const log = state.log.find(l => l.date.slice(0, 10) === menuDay.date); setDayMenu(null); if (log) go({ name: 'summary', id: log.id }); else openDay(menuDay); }}>
              <span className="opticon" aria-hidden>◉</span>
              <span className="mid"><b>View workout</b><span className="small muted">Look back at what you did.</span></span>
              <span aria-hidden>›</span>
            </button>
          ) : durationFor === menuDay.date ? (
            <div className="chips" data-testid="duration-options">{TIMING.durationOptions.map(m => (
              <button key={m} className={menuDay.minutes === m ? 'on' : ''} onClick={() => { if (week) setWeek(resizeDay(week, menuDay.date, m, doneSet)); setDayMenu(null); setDurationFor(null); toast({ text: `${m} min` }); }}>{m} min</button>
            ))}</div>
          ) : (
            <>
              <button className="opt" data-testid="edit-workout" onClick={() => { setDayMenu(null); openDay(menuDay); }}>
                <span className="opticon" aria-hidden>✎</span>
                <span className="mid"><b>Edit workout</b><span className="small muted">Change moves, sets, and load.</span></span>
                <span aria-hidden>›</span>
              </button>
              <button className="opt" data-testid="day-regenerate" onClick={() => { if (week) setWeek(regenerateDay(week, DATA, profile, state, menuDay.date)); setDayMenu(null); toast({ text: 'Workout regenerated' }); }}>
                <span className="opticon" aria-hidden>↻</span>
                <span className="mid"><b>Regenerate</b><span className="small muted">Keep the same muscles with different exercises.</span></span>
                <span aria-hidden>›</span>
              </button>
              <button className="opt" data-testid="skip-workout" onClick={() => { if (week) setWeek(skipDay(week, DATA, profile, state, menuDay.date)); setDayMenu(null); toast({ text: 'Moved on' }); }}>
                <span className="opticon" aria-hidden>→</span>
                <span className="mid"><b>Skip</b><span className="small muted">Leave this day and bring the next workout forward.</span></span>
                <span aria-hidden>›</span>
              </button>
              <button className="opt" data-testid="duration-workout" onClick={() => setDurationFor(menuDay.date)}>
                <span className="opticon" aria-hidden>⏱</span>
                <span className="mid"><b>Duration</b><span className="small muted">Adjust the target workout length.</span></span>
                <span aria-hidden>›</span>
              </button>
              <button className="opt" data-testid="share-workout" onClick={() => shareDay(menuDay)}>
                <span className="opticon"><IconShare /></span>
                <span className="mid"><b>Share</b><span className="small muted">Send this workout to someone else.</span></span>
                <span aria-hidden>›</span>
              </button>
            </>
          )}
        </Sheet>
      )}
      <div className="scrollpad" />
      <button className="fab" data-testid="fab-add" aria-label="Add workout" onClick={() => go({ name: 'train', sheet: true })}>+</button>
      {route.name === 'train' && route.sheet && (
        <Sheet title={genOpen ? 'Generate' : 'Add a workout'} subtitle={genOpen ? 'A session from your goal, your gear, and how you feel.' : 'Generate fills in a session. Build lets you pick the moves.'} onClose={() => { setGenOpen(false); go({ name: 'train' }); }}>
          {!genOpen ? (
            <>
              <button className="opt" onClick={() => setGenOpen(true)}>
                <span className="opticon" aria-hidden><IconGenerate /></span>
                <span className="mid"><b>Generate</b><span className="small muted">A session from your program and how you feel.</span></span>
                <span aria-hidden>›</span>
              </button>
              <button className="opt" onClick={() => openCardio('run')}>
                <span className="opticon" aria-hidden><IconRun /></span>
                <span className="mid"><b>Run</b><span className="small muted">An easy or steady run on its own.</span></span>
                <span aria-hidden>›</span>
              </button>
              <button className="opt" onClick={() => openCardio('ruck')}>
                <span className="opticon" aria-hidden><IconRuck /></span>
                <span className="mid"><b>Ruck</b><span className="small muted">Walk under a pack.</span></span>
                <span aria-hidden>›</span>
              </button>
              <button className="opt" data-testid="add-intervals" onClick={() => openCardio('hiit')}>
                <span className="opticon" aria-hidden><IconTimer /></span>
                <span className="mid"><b>Intervals</b><span className="small muted">EMOM, 30/30, or Tabata.</span></span>
                <span aria-hidden>›</span>
              </button>
              <button className="opt" onClick={() => go({ name: 'manual', forDate: day?.date })}>
                <span className="opticon" aria-hidden><IconPlus /></span>
                <span className="mid"><b>Build</b><span className="small muted">Pick the muscles and the moves yourself.</span></span>
                <span aria-hidden>›</span>
              </button>
              {day && !day.rest && !doneSet.has(day.date) && (
                <button className="opt" onClick={() => { different(day); go({ name: 'train' }); }}>
                  <span className="opticon" aria-hidden><IconGenerate /></span>
                  <span className="mid"><b>Something different</b><span className="small muted">Keep the day, change the format.</span></span>
                  <span aria-hidden>›</span>
                </button>
              )}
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
      {ask && <ConfirmDialog title="Discard this workout?" body={ask.body} confirmLabel="Discard" onCancel={() => setAsk(null)} onConfirm={() => { const runAsk = ask.run; setAsk(null); runAsk(); }} />}
    </div>
  );
}
