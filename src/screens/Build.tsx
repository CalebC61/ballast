import { useMemo, useState } from 'react';
import { useApp } from '../ctx';
import { DATA, exById } from '../engine';
import { BodyFig, Glyph, IconBack } from '../icons';
import { MUSCLE_GROUPS, exercisesForGroups, musclesFor, orderExercises } from '../muscles';
import { Linked } from '../Linked';
import { sessionFromPicks, sessionParts } from '../plan';
import { PRESETS, buildPreset, type PresetId } from '../presets';
import { previewStrength } from '../preview';
import { Rx } from '../Rx';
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
  function openBuilt(next: NonNullable<typeof session>, origin: 'preset' | 'custom', preset?: { id: PresetId; seed: number }) {
    const draft = previewStrength(next);
    draft.origin = origin;
    draft.preset = preset;
    setToday(draft);
    go({ name: 'overview' });
  }
  function generate(id: PresetId) {
    try {
      const next = buildPreset(DATA, profile, state, { id, date: forDate || todayDate(), minutes: profile.sessionMinutes || 45, seed: 1 });
      openBuilt(next, 'preset', { id, seed: 1 });
    } catch {
      toast({ text: 'Add a body weight and a bag in Profile first.' });
    }
  }
  function start() {
    if (!session) return;
    openBuilt(session, 'custom');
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
          <p className="note">A preset builds the whole session. Or pick muscles and choose the moves yourself.</p>
          <div className="exlist">
            {PRESETS.map(p => (
              <button key={p.id} className="alt" data-testid={`preset-${p.id}`} onClick={() => generate(p.id)}>
                <b>{p.label}</b>
                <span className="small muted">{p.id === 'full' ? 'Strength across the whole body' : 'A short hard piece'}</span>
              </button>
            ))}
          </div>
          <div className="h3">Or pick muscles</div>
          <div className="muscles" style={{ flexWrap: 'wrap' }}>
            {MUSCLE_GROUPS.filter(m => m.id !== 'full' && m.id !== 'conditioning').map(m => (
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
              <Glyph exerciseId={e.id} pattern={e.pattern} size={40} />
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
          <p className="note">Nothing starts on this screen. Review opens the workout so you can swap a move, change sets, reps, load, or the length, then press Start.</p>
          {sessionParts(session).filter(p => p.kind !== 'cooldown').map(part => (
            <div key={part.title} className="block" data-testid="part">
              <div className="parthead">{part.title}</div>
              <p className="partline">{part.instruction}</p>
              {part.blocks.map(({ block }) => {
                const cards = block.exercises.map(ex => (
                  <div key={ex.exerciseId} className="exrow">
                    <Glyph exerciseId={ex.exerciseId} pattern={exById(DATA, ex.exerciseId)?.pattern} size={44} name={ex.name} />
                    <div className="mid"><b>{ex.name}</b></div>
                    <Rx ex={ex} units={profile.units} hideSets={part.metcon} />
                  </div>
                ));
                const linked = part.metcon || part.kind === 'superset' || block.exercises.length > 1;
                return linked ? <Linked key={block.id}>{cards}</Linked> : <div key={block.id}>{cards}</div>;
              })}
            </div>
          ))}
          <div className="dock">
            <button className="ghost" onClick={saveTemplate}>Save</button>
            <button className="primary" data-testid="review-workout" onClick={start}>Review workout</button>
          </div>
        </>
      )}
    </div>
  );
}
