import { useState } from 'react';
import { AUTO_KEY, backupStamp, buildBackup, parseBackup, readMeta, writeMeta } from '../backup';
import { AccountCard } from '../cloud';
import { HealthConnectRow } from '../health-connect';
import { useApp } from '../ctx';
import { DATA, type Bag, type LogEntry, type Profile, type Session, type SessionItem } from '../engine';
import { IconBack, Mark } from '../icons';
import { csvEscape, levelFromXp, totalXp, trainedDays } from '../plan';
import { spreadTheseDays, writeSettings } from '../settings';
import { TIMING } from '../timing';
import { TYPE_CHOICES, defaultTrainingDays, loggedDates, preferredTypesOf, regenerateRemaining, settingsKey, trainingDaysOf } from '../week';
import { blankProfile, download, newId, today as todayDate } from '../today';
import { ConfirmDialog, Sheet } from '../ui';

const conv = (w: number, to: 'lb' | 'kg') => +(to === 'kg' ? w / 2.20462 : w * 2.20462).toFixed(1);
const PAIN = (DATA.engine as unknown as { painAreas: string[] }).painAreas;

export function Onboarding({ onSave }: { onSave: (p: Profile) => void }) {
  const [p, setP] = useState<Profile>({ ...blankProfile(), name: '', programId: 'sandbag', goal: 'strength', preferredTypes: ['strength', 'emom'], daysPerWeek: 3, trainingDays: [0, 2, 4] });
  const [step, setStep] = useState(0);
  const gearOk = !!p.bodyweightOnly || p.bags.some(b => b.weight > 0) || (p.kettlebells ?? []).some(k => k.weight > 0) || (p.kbSandbags ?? []).some(k => k.weight > 0);
  const why = step === 0 && !(p.name?.trim() && p.bodyweight > 0) ? 'Add your name and body weight.'
    : step === 1 && !gearOk ? 'Tap a weight you own, or choose bodyweight only.'
    : '';
  const titles = ['You', 'Gear', 'Plan'];
  return (
    <div className="app"><div className="pad onboard">
      <Mark size={48} />
      <div className="dots" aria-label={`Step ${step + 1} of 3`}>
        {[0, 1, 2].map(i => <i key={i} className={i === step ? 'on' : i < step ? 'done' : ''} />)}
      </div>
      <h1 style={{ fontSize: 34, margin: '12px 0 4px' }}>{titles[step]}</h1>
      {step !== 1 && <p className="note">{step === 0 ? 'This stays on your phone.' : 'Goal, length, and the days you train.'}</p>}
      {step === 0 && (
        <>
          <div className="field">Name<input value={p.name ?? ''} placeholder="Your name" onChange={e => setP({ ...p, name: e.target.value })} /></div>
          <div className="field">Units
            <div className="seg">{(['lb', 'kg'] as const).map(u => <button key={u} className={p.units === u ? 'on' : ''} onClick={() => setP({ ...p, units: u })}>{u}</button>)}</div>
          </div>
          <div className="field">Body weight ({p.units})<input inputMode="decimal" type="number" value={p.bodyweight || ''} placeholder="Body weight" onChange={e => setP({ ...p, bodyweight: +e.target.value })} /></div>
        </>
      )}
      {step === 1 && <EquipmentFields profile={p} onChange={setP} intro="Tap each weight you own." />}
      {step === 2 && <PlanFields p={p} set={patch => setP(writeSettings(p, patch))} advanced hideMinutes />}
      {why && <p className="warn">{why}</p>}
      <div className="dock">
        {step > 0 && <button className="ghost" onClick={() => setStep(s => s - 1)}>Back</button>}
        <button className="primary" disabled={!!why} onClick={() => {
          if (why) return;
          if (step < 2) { setStep(s => s + 1); return; }
          onSave(p);
        }}>{step < 2 ? 'Next' : 'Start training'}</button>
      </div>
    </div></div>
  );
}

export function Profile() {
  const { profile, setProfile, state, week: plan, setWeek, route, go, toast } = useApp();
  const section = route.name === 'profile' ? route.section : undefined;
  if (section === 'training') return <Training />;
  if (section === 'equipment') return <Equipment />;
  if (section === 'gear') return <Gear />;
  if (section === 'data') return <DataPort />;
  const backedUp = backupStamp(readMeta(), localStorage.getItem(AUTO_KEY));
  const initial = (profile.name || 'Y').slice(0, 1).toUpperCase();
  const lvl = levelFromXp(totalXp(state));
  const done = loggedDates(state);
  const plannedDone = plan?.days.filter(d => !d.rest && done.has(d.date)).length ?? trainedDays(state, todayDate());
  const plannedGoal = plan?.days.filter(d => !d.rest).length || profile.daysPerWeek;
  return (
    <div>
      <div className="top"><h1>Profile</h1></div>
      <div className="card">
        <div className="row">
          <div style={{ width: 64, height: 64, borderRadius: 32, background: '#00d4ff', color: '#041820', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 26 }}>{initial}</div>
          <div>
            <b style={{ fontSize: 22 }}>{profile.name || 'Your name'}</b>
            <div className="small muted">Level {lvl.level} · {profile.bodyweight} {profile.units}</div>
          </div>
        </div>
        <div className="stats" style={{ marginTop: 12 }}>
          <div className="stat"><span>This week</span><b>{plannedDone}/{plannedGoal}</b></div>
          <div className="stat"><span>Bags</span><b>{profile.bags.length}</b></div>
          <div className="stat"><span>Bells</span><b data-testid="kb-bag-count">{profile.kettlebells.length + (profile.kbSandbags ?? []).length}</b></div>
        </div>
      </div>
      <AccountCard />
      <HealthConnectRow />
      <div className="field">Units
        <div className="seg">{(['lb', 'kg'] as const).map(u => <button key={u} className={profile.units === u ? 'on' : ''} onClick={() => {
          if (profile.units === u) return;
          const next = { ...profile, units: u, bodyweight: conv(profile.bodyweight, u), bags: profile.bags.map(b => ({ ...b, weight: conv(b.weight, u), minFill: b.minFill != null ? conv(b.minFill, u) : undefined, maxFill: b.maxFill != null ? conv(b.maxFill, u) : undefined, step: b.step ? conv(b.step, u) : b.step })), kettlebells: profile.kettlebells.map(k => ({ ...k, weight: conv(k.weight, u) })), kbSandbags: (profile.kbSandbags ?? []).map(k => ({ ...k, weight: conv(k.weight, u) })), dumbbells: (profile.dumbbells ?? []).map(k => ({ ...k, weight: conv(k.weight, u) })), ruckPlates: (profile.ruckPlates ?? []).map(k => ({ ...k, weight: conv(k.weight, u) })) };
          setProfile(next);
          if (plan) setWeek(regenerateRemaining(plan, DATA, next, state, todayDate()));
          toast({ text: 'Your plan was updated' });
        }}>{u}</button>)}</div>
      </div>
      <button className="item" data-testid="open-equipment" onClick={() => go({ name: 'profile', section: 'equipment' })}><div className="mid"><b>Equipment</b><div className="small muted">Sandbags, bells, a bar, bands, and whatever else you train with</div></div><span aria-hidden>›</span></button>
      <button className="item" onClick={() => go({ name: 'profile', section: 'gear' })}><div className="mid"><b>Sandbags and kettlebells</b><div className="small muted" data-testid="gear-summary">{[
        ...profile.bags.map(b => b.weight ? `${b.name || 'Sandbag'} ${b.weight} ${profile.units}` : (b.name || 'Sandbag')),
        ...(profile.kbSandbags ?? []).filter(k => k.weight > 0).map(k => `Kettlebell sandbag ${k.weight} ${profile.units}`),
        ...profile.kettlebells.filter(k => k.weight > 0).map(k => `Kettlebell ${k.weight} ${profile.units}`),
      ].join(' · ') || 'Add what you own'}</div></div><span aria-hidden>›</span></button>
      <button className="item" onClick={() => go({ name: 'profile', section: 'training' })}><div className="mid"><b>Training</b><span className="small muted">{({ general: 'General', strength: 'Strength', hybrid: 'Hybrid', ruck: 'Ruck' } as Record<string, string>)[profile.goal ?? 'general']}</span></div><span aria-hidden>›</span></button>
      <button className="item" onClick={async () => {
        if (profile.notify) { setProfile(p => ({ ...p, notify: false })); return; }
        if (!('Notification' in window)) { toast({ text: 'This browser does not offer notifications.' }); return; }
        const perm = await Notification.requestPermission();
        setProfile(p => ({ ...p, notify: perm === 'granted' }));
        if (perm !== 'granted') toast({ text: 'Notifications stay off until the browser allows them.' });
      }}><div className="mid"><b>Rest notifications</b><span className="small muted">{profile.notify ? 'On' : 'Off'}</span></div><span aria-hidden>›</span></button>
      <button className="secondary" data-testid="backup-now" onClick={() => go({ name: 'profile', section: 'data' })}>Back up this phone</button>
      <p className="small muted">Last backup: {backedUp ? new Date(backedUp).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : 'never'}. Clearing this browser’s data deletes Ballast.</p>
    </div>
  );
}

function WorkoutTypes({ types, set, advanced }: { types: string[]; set: (next: string[]) => void; advanced?: boolean }) {
  const [open, setOpen] = useState(false);
  const chips = (
    <div className="chips">{TYPE_CHOICES.map(t => <button key={t.id} type="button" className={types.includes(t.id) ? 'on' : ''} onClick={() => {
      const next = types.includes(t.id) ? types.filter(x => x !== t.id) : [...types, t.id];
      if (!next.length) return;
      set(next);
    }}>{t.label}</button>)}</div>
  );
  if (!advanced) return <div className="field">Workout types{chips}</div>;
  return (
    <div className="field">
      <button type="button" className="linkish" onClick={() => setOpen(v => !v)}>{open ? 'Hide advanced' : 'Advanced'}</button>
      {open && chips}
    </div>
  );
}

function PlanFields({ p, set, advanced = false, hideMinutes = false }: { p: Profile; set: (patch: Partial<Profile>) => void; advanced?: boolean; hideMinutes?: boolean }) {
  const days = trainingDaysOf(p);
  const types = preferredTypesOf(p);
  const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return (
    <>
      <div className="field">Goal
        <div className="seg">{([['General', 'general'], ['Strength', 'strength'], ['Hybrid', 'hybrid'], ['Ruck', 'ruck']] as const).map(([label, id]) => <button key={id} type="button" className={(p.goal ?? 'general') === id ? 'on' : ''} onClick={() => set({ goal: id })}>{label}</button>)}</div>
      </div>
      <div className="field">Workout length
        <div className="seg">{TIMING.durationOptions.map(m => <button key={m} type="button" className={p.sessionMinutes === m ? 'on' : ''} onClick={() => set({ sessionMinutes: m })}>{m} min</button>)}</div>
        {!hideMinutes && <input aria-label="Custom minutes" type="number" min={20} max={90} value={p.sessionMinutes} onChange={e => { const n = Math.min(90, Math.max(20, +e.target.value || p.sessionMinutes)); set({ sessionMinutes: n }); }} />}
      </div>
      <div className="field">Training days
        <div className="chips">{names.map((name, i) => <button key={name} type="button" className={days.includes(i) ? 'on' : ''} onClick={() => {
          const next = days.includes(i) ? days.filter(d => d !== i) : [...days, i].sort((a, b) => a - b);
          if (!next.length) return;
          set({ trainingDays: next, daysPerWeek: next.length });
        }}>{name}</button>)}</div>
        <button type="button" className="linkish" onClick={() => { const next = spreadTheseDays(days.length); set({ daysPerWeek: next.daysPerWeek, trainingDays: next.trainingDays }); }}>{spreadTheseDays(days.length).label}</button>
      </div>
      <WorkoutTypes types={types} set={next => set({ preferredTypes: next })} advanced={advanced} />
    </>
  );
}

const PROGRAMMING = new Set(['sessionMinutes', 'daysPerWeek', 'trainingDays', 'goal', 'experience', 'preferredTypes', 'programId', 'variety', 'bodyweight', 'bags', 'kettlebells', 'kbSandbags', 'dumbbells', 'bodyweightOnly', 'pullupBar', 'bands', 'plyoBox', 'machines']);

export function ProgramCards({ onUse }: { onUse: (patch: Partial<Profile>) => void }) {
  const { profile } = useApp();
  const [detail, setDetail] = useState<string | null>(null);
  const prog = DATA.programs.find(p => p.id === detail);
  return (
    <>
      <div className="exlist" data-testid="program-list">
        {DATA.programs.map(item => (
          <button key={item.id} className="card" data-testid={`program-${item.id}`} style={{ textAlign: 'left', color: 'inherit', width: '100%' }} onClick={() => setDetail(item.id)}>
            <div className="between"><b>{item.name}</b>{profile.programId === item.id && <span className="pill">On</span>}</div>
            <div className="small">{item.pitch}</div>
            <div className="small muted">{item.daysPerWeek} days a week · {item.weeks} weeks</div>
          </button>
        ))}
      </div>
      {prog && (
        <Sheet title={prog.name} onClose={() => setDetail(null)}>
          <div data-testid="program-detail">
            <p className="note">{prog.pitch}</p>
            <p><b>Who it's for.</b> {prog.who}</p>
            <p><b>Days.</b> {prog.daysPerWeek} a week, for {prog.weeks} weeks.</p>
            <p><b>Week.</b> {prog.split}</p>
            <p><b>Formats.</b> {(prog.formats ?? []).map(id => TYPE_CHOICES.find(t => t.id === id)?.label ?? id).join(', ')}</p>
            <p><b>Progression.</b> {prog.progression}</p>
            <p><b>Deload.</b> {prog.deloadNote}</p>
            <button className="primary" data-testid="use-program" onClick={() => {
              const days = defaultTrainingDays(prog.daysPerWeek);
              onUse({ programId: prog.id, goal: prog.goal, daysPerWeek: prog.daysPerWeek, trainingDays: days, sessionMinutes: 50, preferredTypes: prog.formats });
              setDetail(null);
            }}>Use this program</button>
          </div>
        </Sheet>
      )}
    </>
  );
}

function Training() {
  const { profile, setProfile, state, setState, week, setWeek, go, toast } = useApp();
  const set = (patch: Partial<Profile>, logWeight = false) => {
    if (logWeight && patch.bodyweight && patch.bodyweight !== profile.bodyweight) {
      setState(s => ({ ...s, weightLog: [...(s.weightLog ?? []), { date: todayDate(), weight: patch.bodyweight! }] }));
    }
    const next = writeSettings(profile, patch);
    setProfile(next);
    const affects = Object.keys(patch).some(k => PROGRAMMING.has(k));
    if (affects && week) {
      setWeek(regenerateRemaining(week, DATA, next, state, todayDate()));
      toast({ text: patch.programId ? 'Your plan was updated. Open days were rebuilt at 50 minutes.' : 'Your plan was updated' });
    } else toast({ text: 'Saved' });
  };
  const switchUnits = (u: 'lb' | 'kg') => {
    if (u === profile.units) return;
    set({
      units: u,
      bodyweight: conv(profile.bodyweight, u),
      bags: profile.bags.map(b => ({ ...b, weight: conv(b.weight, u), minFill: b.minFill != null ? conv(b.minFill, u) : undefined, maxFill: b.maxFill != null ? conv(b.maxFill, u) : undefined, step: b.step ? conv(b.step, u) : b.step })),
      kettlebells: profile.kettlebells.map(k => ({ ...k, weight: conv(k.weight, u) })),
      kbSandbags: (profile.kbSandbags ?? []).map(k => ({ ...k, weight: conv(k.weight, u) })),
      dumbbells: (profile.dumbbells ?? []).map(k => ({ ...k, weight: conv(k.weight, u) })),
      ruckPlates: (profile.ruckPlates ?? []).map(k => ({ ...k, weight: conv(k.weight, u) })),
    });
  };
  return (
    <div>
      <div className="top"><button className="back" aria-label="Back" onClick={() => go({ name: 'profile' })}><IconBack /></button><h1>Training</h1></div>
      <div className="field">Name<input value={profile.name ?? ''} onChange={e => set({ name: e.target.value })} /></div>
      <div className="field">Units<div className="seg">{(['lb', 'kg'] as const).map(u => <button key={u} className={profile.units === u ? 'on' : ''} onClick={() => switchUnits(u)}>{u}</button>)}</div></div>
      <div className="field">Body weight ({profile.units})<input type="number" value={profile.bodyweight || ''} onChange={e => set({ bodyweight: +e.target.value }, true)} /></div>
      <div className="field">Experience<div className="seg">{([['New', 1], ['Some', 2], ['Lots', 3]] as const).map(([l, v]) => <button key={v} className={profile.experience === v ? 'on' : ''} onClick={() => set({ experience: v })}>{l}</button>)}</div></div>
      <div className="h3">Program</div>
      <ProgramCards onUse={patch => set(patch)} />
      {DATA.programs.find(p => p.id === profile.programId)?.countBackFromEvent && <div className="field">Event date<input type="date" value={profile.eventDate ?? ''} onChange={e => set({ eventDate: e.target.value })} /></div>}
      <PlanFields p={profile} set={patch => set(patch)} />
      {week && week.signature !== settingsKey(profile) && <button className="primary" onClick={() => { setWeek(regenerateRemaining(week, DATA, profile, state, todayDate())); }}>Rebuild the rest of this week</button>}
      <div className="field">Rest, main lifts (seconds)<input type="number" step={15} value={profile.restCompound ?? 120} onChange={e => set({ restCompound: +e.target.value })} /></div>
      <div className="field">Rest, accessories (seconds)<input type="number" step={15} value={profile.restAccessory ?? 90} onChange={e => set({ restAccessory: +e.target.value })} /></div>
      <div className="field">Variety
        <div className="seg">{([['Only my types', 'strict'], ['Mix in others', 'mix']] as const).map(([label, id]) => <button key={id} type="button" className={(profile.variety ?? 'strict') === id ? 'on' : ''} onClick={() => set({ variety: id })}>{label}</button>)}</div>
      </div>
      <label className="row"><input className="checky" type="checkbox" checked={!!profile.ruckConservative} onChange={e => set({ ruckConservative: e.target.checked })} /> Keep heavy rucks to about one every two weeks</label>
      <label className="row"><input className="checky" type="checkbox" checked={profile.unlockAdvanced} onChange={e => set({ unlockAdvanced: e.target.checked })} /> I can already do snatches, throws and overhead work safely</label>
      <div className="h3">Anything that hurts?</div>
      <div className="chips">{PAIN.map(a => <button key={a} className={profile.painAreas.includes(a) ? 'on' : ''} onClick={() => set({ painAreas: profile.painAreas.includes(a) ? profile.painAreas.filter(x => x !== a) : [...profile.painAreas, a] })}>{a}</button>)}</div>
      {!!profile.excluded.length && <div className="chips">{profile.excluded.map(id => <button key={id} onClick={() => set({ excluded: profile.excluded.filter(x => x !== id) })}>{DATA.exercises.find(e => e.id === id)?.name ?? id} ✕</button>)}</div>}
      <div className="field">Exclude a move
        <select value="" onChange={e => e.target.value && set({ excluded: [...profile.excluded, e.target.value] })}>
          <option value="">Pick an exercise…</option>
          {DATA.exercises.filter(e => !profile.excluded.includes(e.id)).map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
      </div>
      {state.weightLog?.length ? <p className="small muted">Weight log: {state.weightLog.length} entries</p> : null}
    </div>
  );
}

function EquipmentFields({ profile, onChange, onGear, intro }: { profile: Profile; onChange: (next: Profile) => void; onGear?: () => void; intro?: string }) {
  const [bell, setBell] = useState('');
  const [dumb, setDumb] = useState('');
  const [kbBag, setKbBag] = useState('');
  const [bag, setBag] = useState('');
  const [plate, setPlate] = useState('');
  const machines = profile.machines ?? [];
  return (
    <div data-testid="equipment">
      <p className="note">{intro ?? 'Tap what you own. Add every weight you actually have. The plan only uses these.'}</p>
      <button className={`card ${profile.bodyweightOnly ? 'on' : ''}`} style={{ width: '100%', textAlign: 'left', color: 'inherit' }} onClick={() => onChange({ ...profile, bodyweightOnly: !profile.bodyweightOnly })}>
        <b>Bodyweight only</b><div className="small muted">{profile.bodyweightOnly ? 'On. Loaded moves stay out.' : 'Off. Bags and bells can be programmed.'}</div>
      </button>
      <div className="h3">Sandbag</div>
      <div className="chips">{[20, 40, 50, 60, 80, 100].map(w => {
        const on = profile.bags.some(b => b.weight === w);
        return <button key={w} className={on ? 'on' : ''} onClick={() => {
          const bags = on ? profile.bags.filter(b => b.weight !== w) : [...profile.bags, { id: newId(), name: 'Sandbag', weight: w, handles: true, adjustable: false }];
          onChange({ ...profile, bags });
        }}>{w} {profile.units}</button>;
      })}
      {profile.bags.filter(b => ![20, 40, 50, 60, 80, 100].includes(b.weight) && b.weight > 0).map(b => (
        <button key={b.id} className="on" onClick={() => onChange({ ...profile, bags: profile.bags.filter(x => x.id !== b.id) })}>{b.weight} {profile.units}</button>
      ))}
      </div>
      <div className="row"><input inputMode="decimal" type="number" value={bag} placeholder={`Other sandbag ${profile.units}`} onChange={e => setBag(e.target.value)} /><button className="ghost tap" onClick={() => { const w = Number(bag); if (w > 0) onChange({ ...profile, bags: [...profile.bags, { id: newId(), name: 'Sandbag', weight: w, handles: true, adjustable: false }] }); setBag(''); }}>Add</button></div>
      <div className="h3">Kettlebell sandbag</div>
      <div className="row"><input inputMode="decimal" type="number" value={kbBag} placeholder={profile.units} onChange={e => setKbBag(e.target.value)} /><button className="ghost" onClick={() => { const w = Number(kbBag); if (w > 0) onChange({ ...profile, kbSandbags: [...(profile.kbSandbags ?? []), { id: newId(), weight: w }] }); setKbBag(''); }}>Add</button></div>
      <div className="chips">{(profile.kbSandbags ?? []).map(k => <button key={k.id} className="on" onClick={() => onChange({ ...profile, kbSandbags: (profile.kbSandbags ?? []).filter(x => x.id !== k.id) })}>{k.weight} {profile.units}</button>)}</div>
      <div className="h3">Kettlebells</div>
      <div className="row"><input inputMode="decimal" type="number" value={bell} placeholder={profile.units} onChange={e => setBell(e.target.value)} /><button className="ghost" data-testid="add-bell" onClick={() => { const w = Number(bell); if (w > 0) onChange({ ...profile, kettlebells: [...profile.kettlebells, { id: newId(), weight: w }] }); setBell(''); }}>Add</button></div>
      <div className="chips">{profile.kettlebells.map(k => <button key={k.id} className="on" onClick={() => onChange({ ...profile, kettlebells: profile.kettlebells.filter(x => x.id !== k.id) })}>{k.weight} {profile.units}</button>)}</div>
      <div className="h3">Dumbbells</div>
      <div className="row"><input inputMode="decimal" type="number" value={dumb} placeholder={profile.units} onChange={e => setDumb(e.target.value)} /><button className="ghost" onClick={() => { const w = Number(dumb); if (w > 0) onChange({ ...profile, dumbbells: [...(profile.dumbbells ?? []), { id: newId(), weight: w }] }); setDumb(''); }}>Add</button></div>
      <div className="chips">{(profile.dumbbells ?? []).map(k => <button key={k.id} className="on" onClick={() => onChange({ ...profile, dumbbells: (profile.dumbbells ?? []).filter(x => x.id !== k.id) })}>{k.weight} {profile.units}</button>)}</div>
      <div className="h3">Ruck plate or vest</div>
      <div className="row"><input inputMode="decimal" type="number" value={plate} placeholder={profile.units} onChange={e => setPlate(e.target.value)} /><button className="ghost" data-testid="add-ruck-plate" onClick={() => { const w = Number(plate); if (w > 0) onChange({ ...profile, ruckPlates: [...(profile.ruckPlates ?? []), { id: newId(), weight: w }] }); setPlate(''); }}>Add</button></div>
      <div className="chips">{(profile.ruckPlates ?? []).map(k => <button key={k.id} className="on" onClick={() => onChange({ ...profile, ruckPlates: (profile.ruckPlates ?? []).filter(x => x.id !== k.id) })}>{k.weight} {profile.units}</button>)}</div>
      <div className="h3">Also</div>
      <div className="chips">
        <button className={profile.pullupBar ? 'on' : ''} onClick={() => onChange({ ...profile, pullupBar: !profile.pullupBar })}>Pull-up bar</button>
        <button className={profile.bands ? 'on' : ''} onClick={() => onChange({ ...profile, bands: !profile.bands })}>Bands</button>
        <button className={profile.plyoBox ? 'on' : ''} onClick={() => onChange({ ...profile, plyoBox: !profile.plyoBox })}>Box</button>
        {['Rower', 'Bike', 'Runner'].map(name => <button key={name} className={machines.includes(name) ? 'on' : ''} onClick={() => {
          const next = machines.includes(name) ? machines.filter(m => m !== name) : [...machines, name];
          onChange({ ...profile, machines: next });
        }}>{name}</button>)}
      </div>
      {onGear && <button className="linkish" onClick={onGear}>Edit sandbag names and adjustable fills</button>}
    </div>
  );
}

function Equipment() {
  const { profile, setProfile, week, setWeek, state, go, toast } = useApp();
  function save(next: Profile) {
    setProfile(next);
    if (week) setWeek(regenerateRemaining(week, DATA, next, state, todayDate()));
    toast({ text: 'Your plan was updated' });
  }
  return (
    <div>
      <div className="top"><button className="back" aria-label="Back" onClick={() => go({ name: 'profile' })}><IconBack /></button><h1>Equipment</h1></div>
      <EquipmentFields profile={profile} onChange={save} onGear={() => go({ name: 'profile', section: 'gear' })} />
    </div>
  );
}

function Gear() {
  const { profile, setProfile, week, setWeek, state, go, toast } = useApp();
  const commit = (next: Profile) => {
    setProfile(next);
    if (week) setWeek(regenerateRemaining(week, DATA, next, state, todayDate()));
    toast({ text: 'Your plan was updated' });
  };
  const setBags = (bags: Bag[]) => commit({ ...profile, bags });
  return (
    <div>
      <div className="top"><button className="back" aria-label="Back" onClick={() => go({ name: 'profile' })}><IconBack /></button><h1>Loads you own</h1></div>
      <p className="note">The load picker only offers these. Kettlebell sandbags are sandbags with kettlebell handles, and they are their own weights.</p>
      {profile.bags.map((b, i) => (
        <div key={b.id} className="card bag">
          <div className="between"><input value={b.name} onChange={e => setBags(profile.bags.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} /><button className="ghost" onClick={() => setBags(profile.bags.filter((_, j) => j !== i))}>Remove</button></div>
          {!b.adjustable && <div className="field">Weight ({profile.units})<input type="number" value={b.weight || ''} onChange={e => setBags(profile.bags.map((x, j) => j === i ? { ...x, weight: +e.target.value } : x))} /></div>}
          <label className="row"><input className="checky" type="checkbox" checked={b.handles} onChange={e => setBags(profile.bags.map((x, j) => j === i ? { ...x, handles: e.target.checked } : x))} /> Handles</label>
          <label className="row"><input className="checky" type="checkbox" checked={b.adjustable} onChange={e => setBags(profile.bags.map((x, j) => j === i ? { ...x, adjustable: e.target.checked, minFill: x.minFill ?? x.weight, maxFill: x.maxFill ?? x.weight, step: x.step ?? 5 } : x))} /> Adjustable fill</label>
          {b.adjustable && (
            <div className="row">
              <label className="field">Min<input type="number" value={b.minFill ?? ''} onChange={e => setBags(profile.bags.map((x, j) => j === i ? { ...x, minFill: +e.target.value } : x))} /></label>
              <label className="field">Max<input type="number" value={b.maxFill ?? ''} onChange={e => setBags(profile.bags.map((x, j) => j === i ? { ...x, maxFill: +e.target.value, weight: +e.target.value } : x))} /></label>
              <label className="field">Step<input type="number" value={b.step ?? ''} onChange={e => setBags(profile.bags.map((x, j) => j === i ? { ...x, step: +e.target.value } : x))} /></label>
            </div>
          )}
        </div>
      ))}
      <button className="ghost" onClick={() => setBags([...profile.bags, { id: newId(), name: `Bag ${profile.bags.length + 1}`, weight: 0, handles: true, adjustable: false }])}>Add sandbag</button>
      <div className="h3">Kettlebells</div>
      {profile.kettlebells.map((k, i) => (
        <div key={k.id} className="row">
          <input type="number" value={k.weight || ''} placeholder={profile.units} onChange={e => commit({ ...profile, kettlebells: profile.kettlebells.map((x, j) => j === i ? { ...x, weight: +e.target.value } : x) })} />
          <button className="ghost" onClick={() => commit({ ...profile, kettlebells: profile.kettlebells.filter((_, j) => j !== i) })}>Remove</button>
        </div>
      ))}
      <button className="ghost" onClick={() => commit({ ...profile, kettlebells: [...profile.kettlebells, { id: newId(), weight: 0 }] })}>Add kettlebell</button>
      <div className="h3">Kettlebell sandbags</div>
      {(profile.kbSandbags ?? []).map((k, i) => (
        <div key={k.id} className="row">
          <input type="number" value={k.weight || ''} placeholder={profile.units} onChange={e => commit({ ...profile, kbSandbags: (profile.kbSandbags ?? []).map((x, j) => j === i ? { ...x, weight: +e.target.value } : x) })} />
          <button className="ghost" onClick={() => commit({ ...profile, kbSandbags: (profile.kbSandbags ?? []).filter((_, j) => j !== i) })}>Remove</button>
        </div>
      ))}
      <button className="ghost" data-testid="add-kb-sandbag" onClick={() => commit({ ...profile, kbSandbags: [...(profile.kbSandbags ?? []), { id: newId(), weight: 0 }] })}>Add kettlebell sandbag</button>
    </div>
  );
}

function DataPort() {
  const { profile, setProfile, state, setState, today, week, run, setToday, setWeek, setRun, go, toast } = useApp();
  const [meta, setMeta] = useState(readMeta);
  const [ask, setAsk] = useState<null | { body: string; run: () => void }>(null);
  function stamp() {
    const next = { lastBackupAt: Date.now() };
    writeMeta(next);
    setMeta(next);
  }
  function exportJson() {
    const file = { ...buildBackup(profile, state, today, week, run), state };
    download(`ballast-backup-${todayDate()}.json`, JSON.stringify(file), 'application/json');
    stamp();
    toast({ text: 'Backup saved. Keep that file somewhere else.' });
  }
  function restore(file: NonNullable<ReturnType<typeof parseBackup>>) {
    setProfile(file.profile);
    setState(file.state);
    setToday(file.today);
    setWeek(file.week);
    setRun(file.run);
    toast({ text: 'Backup restored' });
  }
  function restoreAuto() {
    let parsed: unknown = null;
    try { parsed = JSON.parse(localStorage.getItem(AUTO_KEY) || 'null'); } catch { parsed = null; }
    const file = parseBackup(parsed);
    if (!file) { toast({ text: 'No backup is saved on this phone yet.' }); return; }
    setAsk({ body: 'Replace this phone’s Ballast data with the last automatic backup?', run: () => restore(file) });
  }
  function exportCsv() {
    const rows = [['date', 'kind', 'title', 'exercise', 'load', 'unit', 'target', 'done', 'rating', 'minutes', 'distance_m', 'kcal', 'volume', 'xp', 'note']];
    for (const l of state.log) {
      if (l.kind === 'offplan') rows.push([l.date, 'offplan', l.title ?? l.offplan?.type ?? '', l.offplan?.type ?? '', String(l.offplan?.ruck ?? ''), profile.units, '', '', l.offplan?.effort ?? '', String(l.offplan?.minutes ?? ''), String(l.distanceM ?? l.offplan?.distanceM ?? ''), String(l.kcal ?? ''), String(l.volume ?? ''), String(l.xp ?? ''), l.note ?? '']);
      else for (const i of l.session?.items ?? []) {
        const r = l.results?.find(x => x.exerciseId === i.exerciseId);
        rows.push([l.date, 'session', l.title ?? l.session?.dayName ?? '', i.name, String(i.load?.weight ?? ''), profile.units, i.reps.join('-'), (r?.repsDone ?? []).join('-'), r?.rating ?? '', String(l.seconds ? Math.round(l.seconds / 60) : l.session?.minutes ?? ''), '', String(l.kcal ?? ''), String(l.volume ?? ''), String(l.xp ?? ''), l.note ?? '']);
      }
    }
    download(`ballast-log-${todayDate()}.csv`, rows.map(r => r.map(c => csvEscape(String(c))).join(',')).join('\n'));
  }
  async function onFile(file: File) {
    const text = await file.text();
    try {
      if (file.name.toLowerCase().endsWith('.csv') || text.trimStart().startsWith('date,')) {
        const added = parseCsvLog(text, profile.programId);
        if (!added.length) { toast({ text: 'No rows found in that file.' }); return; }
        setAsk({ body: `Add ${added.length} imported ${added.length === 1 ? 'entry' : 'entries'} to this phone?`, run: () => { setState(s => ({ ...s, log: [...s.log, ...added] })); toast({ text: 'Import added to your log' }); } });
        return;
      }
      const backup = parseBackup(JSON.parse(text));
      if (!backup) { toast({ text: 'That file is not a Ballast backup.' }); return; }
      setAsk({ body: 'Replace this phone’s Ballast data with the backup?', run: () => restore(backup) });
    } catch {
      toast({ text: 'Could not read that file.' });
    }
  }
  return (
    <div>
      <div className="top"><button className="back" aria-label="Back" onClick={() => go({ name: 'profile' })}><IconBack /></button><h1>Your data</h1></div>
      <p className="warn">Clearing this browser’s saved websites, or using a private window, wipes Ballast. A backup file is the copy that survives that.</p>
      <p className="note">Last backup: {backupStamp(meta, localStorage.getItem(AUTO_KEY)) ? new Date(backupStamp(meta, localStorage.getItem(AUTO_KEY))!).toLocaleString() : 'never'}. JSON is the full backup. CSV is a spreadsheet of the log. Restoring JSON replaces what is on this phone.</p>
      <button className="primary" onClick={exportJson}>Back up now</button>
      <button className="ghost" style={{ width: '100%', marginTop: 8 }} onClick={restoreAuto}>Restore phone copy</button>
      <button className="ghost" style={{ width: '100%', marginTop: 8 }} onClick={exportCsv}>Export CSV</button>
      <label className="ghost" style={{ display: 'block', textAlign: 'center', marginTop: 8 }}>Import JSON or CSV
        <input hidden type="file" accept=".json,.csv,application/json,text/csv" onChange={e => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }} />
      </label>
      {ask && <ConfirmDialog title="Are you sure?" body={ask.body} confirmLabel="Replace" onCancel={() => setAsk(null)} onConfirm={() => { const go = ask.run; setAsk(null); go(); }} />}
    </div>
  );
}

function parseCsv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}

function parseCsvLog(text: string, programId: string): LogEntry[] {
  const rows = parseCsv(text);
  if (rows.length < 2) return [];
  const head = rows[0].map(h => h.trim().toLowerCase());
  const idx = (n: string) => head.indexOf(n);
  const groups = new Map<string, { date: string; items: SessionItem[]; results: LogEntry['results']; title: string; minutes: number; note: string }>();
  const out: LogEntry[] = [];
  for (const r of rows.slice(1)) {
    const get = (n: string) => r[idx(n)] ?? '';
    const date = get('date') || todayDate();
    const kind = get('kind') || 'session';
    if (kind === 'offplan') {
      out.push({ id: newId(), date, kind: 'offplan', title: get('title') || get('exercise') || 'Cardio', note: get('note'), kcal: num(get('kcal')), volume: num(get('volume')), xp: num(get('xp')), distanceM: num(get('distance_m')), offplan: { type: get('exercise') || get('title') || 'Cardio', minutes: num(get('minutes')) || 0, effort: (get('rating') === 'low' || get('rating') === 'hard' ? get('rating') : 'moderate') as 'low' | 'moderate' | 'hard', distanceM: num(get('distance_m')), ruck: num(get('load')) } });
      continue;
    }
    const key = `${date}|${get('title')}`;
    const g = groups.get(key) ?? { date, items: [], results: [], title: get('title') || 'Imported', minutes: num(get('minutes')), note: get('note') };
    const exerciseId = get('exercise').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || newId();
    const reps = get('done').split(/[^0-9.]+/).filter(Boolean).map(Number);
    const target = get('target').split(/[^0-9.]+/).filter(Boolean).map(Number);
    g.items.push({ slot: 'extra', exerciseId, name: get('exercise') || 'Exercise', ladder: exerciseId, sets: Math.max(1, reps.length || target.length || 1), reps: target.length ? target : reps, dose: 'reps', load: num(get('load')) ? { bagId: 'import', bagName: 'Imported', weight: num(get('load')), handles: true } : undefined, reasons: [] });
    const rating = get('rating');
    g.results!.push({ exerciseId, ladder: exerciseId, repsDone: reps, rating: rating === 'easy' || rating === 'right' || rating === 'hard' ? rating : undefined });
    groups.set(key, g);
  }
  for (const g of groups.values()) {
    const session: Session = { kind: 'full', blocks: [], date: g.date, dayName: g.title, nameLocked: true, programId, blockName: 'Imported', week: 1, deload: false, readiness: 'normal', minutes: g.minutes || 30, items: g.items, why: 'Imported from a spreadsheet.', reasons: [] };
    out.push({ id: newId(), date: g.date, kind: 'session', title: g.title, session, results: g.results, note: g.note, seconds: (g.minutes || 0) * 60 });
  }
  return out;
}

function num(v: string) { const n = Number(v); return Number.isFinite(n) ? n : 0; }
