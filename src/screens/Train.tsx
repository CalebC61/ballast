import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useApp } from '../ctx';
import { DATA, buildSession, exById, weekStart } from '../engine';
import { Glyph, IconDots, IconProfile, IconShare, Mark, Ring } from '../icons';
import { countWork, loggedBlurb, muscleLine, readinessScore, sessionFromPicks } from '../plan';
import { cardioKindOf, discardInProgress, previewStrength } from '../preview';
import { readSettings } from '../settings';
import { TIMING } from '../timing';
import { today as todayDate } from '../today';
import { Sheet } from '../ui';
import { buildWeek, legWarning, loggedDates, moveOpenDay, preferredTypesOf, regenerateDay, regenerateRemaining, regenerateWeek, resizeDay, skipDay, settingsKey, workoutShareText, typeLabel, type WeekDayPlan } from '../week';
const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function Train() {
  const { profile, state, today, setToday, run, setRun, week, setWeek, go, route, toast, clock } = useApp();
  const [genOpen, setGenOpen] = useState(false);
  const [weekMenu, setWeekMenu] = useState(false);
  const [reorder, setReorder] = useState(false);
  const [confirmWeek, setConfirmWeek] = useState(false);
  const [dayMenu, setDayMenu] = useState<string | null>(null);
  const [durationFor, setDurationFor] = useState<string | null>(null);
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

  const doneCount = week?.days.filter(d => !d.rest && doneSet.has(d.date)).length ?? 0;
  const goal = week?.days.filter(d => !d.rest).length ?? profile.daysPerWeek;
  const menuDay = week?.days.find(d => d.date === dayMenu);
  const menuLogged = !!menuDay && doneSet.has(menuDay.date);
  const menuStarted = !!menuDay && !!today?.startedAt && today.session.date === menuDay.date;

  async function shareDay(d: WeekDayPlan) {
    const text = workoutShareText(d);
    const title = d.session?.dayName ?? typeLabel(d.type);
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
        <div className="label"><span>{doneCount} of {goal} completed this week</span></div>
        <div className="segs">{week?.days.map(d => <i key={d.date} className={!d.rest && doneSet.has(d.date) ? 'on' : ''} />)}</div>
      </div>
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
          const started = !!today?.startedAt && today.session.date === d.date;
          return (
            <div key={d.date} className="hero" data-testid={`day-${d.date}`} data-type={d.type} data-rest={d.rest ? '1' : undefined} role="button" tabIndex={d.rest ? -1 : 0}
              onPointerDown={e => { if ((e.target as HTMLElement).closest('.tilemenu')) return; (e.currentTarget as HTMLDivElement).dataset.x = String(e.clientX); (e.currentTarget as HTMLDivElement).dataset.moved = ''; }}
              onPointerUp={e => {
                const x = Number((e.currentTarget as HTMLDivElement).dataset.x || e.clientX);
                if (Math.abs(e.clientX - x) > 48) (e.currentTarget as HTMLDivElement).dataset.moved = '1';
              }}
              onClick={e => { if ((e.target as HTMLElement).closest('.tilemenu') || (e.currentTarget as HTMLDivElement).dataset.moved || d.rest) return; openDay(d); }}>
              <div className="hero-media">
                <span className="badge">{logged ? 'DONE' : d.rest ? 'REST' : d.date === date ? 'TODAY' : typeLabel(d.type).toUpperCase()}</span>
                {!d.rest && (logged || !started) && (
                  <button className="tilemenu" data-testid={`day-menu-${d.date}`} aria-label="Workout options" onClick={e => { e.stopPropagation(); setDayMenu(d.date); }}><IconDots /></button>
                )}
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
            </div>
          );
        })}
      </div>
      {day && !day.rest && !doneSet.has(day.date) && (
        <>
          <button className="linkish" style={{ marginTop: 8 }} onClick={() => different(day)}>Something different</button>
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
                <span className="mid"><b>{DAY[d.weekday]}</b><span className="small muted">{locked ? 'Finished' : d.session?.dayName ?? typeLabel(d.type)}</span></span>
                {!locked && (
                  <span className="row">
                    <button data-testid={`move-up-${d.date}`} aria-label={`Move ${d.date} earlier`} onClick={() => { const next = moveOpenDay(week, d.date, -1, doneSet); setWeek(next.week); if (next.warning) toast({ text: next.warning }); }}>↑</button>
                    <button data-testid={`move-down-${d.date}`} aria-label={`Move ${d.date} later`} onClick={() => { const next = moveOpenDay(week, d.date, 1, doneSet); setWeek(next.week); if (next.warning) toast({ text: next.warning }); }}>↓</button>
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
                <span className="mid"><b>Skip</b><span className="small muted">Move on to the following workout.</span></span>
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
