import { useMemo, useState } from 'react';
import { useApp } from '../ctx';
import { DATA, exById } from '../engine';
import { BodyFig, Glyph, IconBack } from '../icons';
import { MUSCLE_GROUPS, exercisesForGroups, musclesFor, orderExercises } from '../muscles';
import { repLabel, sessionFromPicks } from '../plan';
import { newId, today as todayDate } from '../today';

export function Build() {
  const { profile, state, setState, setToday, week, setWeek, route, go, toast } = useApp();
  const forDate = route.name === 'manual' ? route.forDate : undefined;
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [groups, setGroups] = useState<string[]>([]);
  const [ids, setIds] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const [name, setName] = useState('Custom');
  const matches = useMemo(() => exercisesForGroups(DATA.exercises, groups, q), [groups, q]);
  const session = useMemo(() => ids.length ? sessionFromPicks(DATA, profile, state, forDate || todayDate(), ids, name.trim() || 'Custom') : null, [ids, name, profile, state, forDate]);

  function toggleGroup(id: string) {
    setGroups(g => g.includes(id) ? g.filter(x => x !== id) : [...g, id]);
  }
  function toggleEx(id: string) {
    setIds(list => list.includes(id) ? list.filter(x => x !== id) : [...list, id]);
  }
  function orderedIds() {
    return orderExercises(ids.map(id => exById(DATA, id)).filter((e): e is NonNullable<typeof e> => !!e)).map(e => e.id);
  }
  function putOnDay() {
    if (!session || !forDate || !week) return;
    setWeek({ ...week, days: week.days.map(d => d.date === forDate ? { ...d, rest: false, type: 'custom', minutes: session.minutes, session } : d) });
  }
  function saveTemplate() {
    if (!session) return;
    setState(s => ({ ...s, workouts: [...(s.workouts ?? []), { id: newId(), name: name.trim() || 'Custom', exerciseIds: orderedIds(), created: todayDate() }] }));
    putOnDay();
    toast({ text: 'Saved. It is in your library.' });
    go(forDate ? { name: 'train' } : { name: 'library' });
  }
  function start() {
    if (!session) return;
    putOnDay();
    setToday({ session, results: {}, extraExclude: [], readiness: 'normal', minutes: session.minutes, kind: 'full', marks: {} });
    go({ name: 'overview' });
  }

  return (
    <div>
      <div className="top">
        <button className="back" aria-label="Back" onClick={() => step === 1 ? go({ name: 'train' }) : setStep((step - 1) as 1 | 2)}><IconBack /></button>
        <h1 style={{ fontSize: 22 }}>{step === 1 ? 'Muscles' : step === 2 ? 'Exercises' : 'Ready'}</h1>
        <span className="grow" />
        {step === 2 && <b className="neon">{ids.length}</b>}
      </div>
      {step === 1 && (
        <>
          <p className="note">Pick the areas you want. Ballast fills in the sets, reps and load.</p>
          <div className="muscles" style={{ flexWrap: 'wrap' }}>
            {MUSCLE_GROUPS.map(m => (
              <button key={m.id} className="mchip" onClick={() => toggleGroup(m.id)} style={groups.includes(m.id) ? { outline: '2px solid #00d4ff', borderRadius: 12 } : undefined}>
                <BodyFig zone={m.zone} />
                <span>{m.label}</span>
              </button>
            ))}
          </div>
          <div className="dock"><button className="primary" disabled={!groups.length} onClick={() => setStep(2)}>Next</button></div>
        </>
      )}
      {step === 2 && (
        <>
          <input className="search" placeholder="Filter moves" value={q} onChange={e => setQ(e.target.value)} />
          <div className="small muted">{matches.length} moves · {ids.length} selected</div>
          {matches.map(e => (
            <button key={e.id} className="item" onClick={() => toggleEx(e.id)}>
              <Glyph pattern={e.pattern} size={40} />
              <div className="mid"><b>{e.name}</b><div className="small muted">{musclesFor(e).join(', ')}</div></div>
              <span className={ids.includes(e.id) ? 'pill' : 'muted'}>{ids.includes(e.id) ? 'Added' : 'Add'}</span>
            </button>
          ))}
          {!matches.length && <p className="empty">Nothing in those groups. Pick another area.</p>}
          <div className="dock"><button className="primary" disabled={!ids.length} onClick={() => setStep(3)}>Next</button></div>
        </>
      )}
      {step === 3 && session && (
        <>
          <div className="field">Name<input value={name} onChange={e => setName(e.target.value)} /></div>
          <p className="note">Sets, reps, load and rest come from your level, history and the bags you own. Change them after you start if you want.</p>
          {session.blocks.filter(b => b.kind === 'main').flatMap(b => b.exercises).map(ex => (
            <div key={ex.exerciseId} className="exrow">
              <Glyph pattern={exById(DATA, ex.exerciseId)?.pattern} size={44} />
              <div className="mid">
                <b>{ex.name}</b>
                <div className="small muted">{repLabel(ex)}{ex.load ? ` · ${ex.load.weight} ${profile.units}` : ''} · rest {Math.round((session.blocks.find(b => b.exercises.some(e => e.exerciseId === ex.exerciseId))?.restSec ?? 90) / 60)} min</div>
              </div>
            </div>
          ))}
          <div className="dock">
            <button className="ghost" onClick={saveTemplate}>Save</button>
            <button className="primary" onClick={start}>Start</button>
          </div>
        </>
      )}
    </div>
  );
}
