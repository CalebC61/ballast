import { useState } from 'react';
import { useApp } from '../ctx';
import { DATA, exById } from '../engine';
import { BodyFig, Ring } from '../icons';
import { LogMenu } from '../LogMenu';
import { fmtDuration, friendlyDate, levelFromXp, loggedMoveCount, logsThisWeek, muscleZone, patternMuscles, setsByMuscle, streakWeeks, totalXp, weekDates } from '../plan';
import { loggedDates } from '../week';
import { Sheet } from '../ui';
import { today as todayDate } from '../today';

const DAY = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export function Progress() {
  const { profile, state, week, go, toast } = useApp();
  const date = todayDate();
  const goal = Math.max(1, profile.daysPerWeek || 1);
  const xp = totalXp(state);
  const lvl = levelFromXp(xp);
  const days = weekDates(date);
  const logged = loggedDates(state);
  const muscles = setsByMuscle(state, date);
  const latest = [...state.log].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
  const planned = week?.days.filter(d => !d.rest) ?? [];
  const sessions = logsThisWeek(state, date).length;
  const weekCount = planned.filter(d => logged.has(d.date)).length;
  const weekGoal = planned.length || goal;
  const [levelOpen, setLevelOpen] = useState(false);
  const [muscle, setMuscle] = useState<string | null>(null);
  const muscleMoves = muscle ? [...new Set(logsThisWeek(state, date).flatMap(l => (l.session?.items ?? []).filter(i => (patternMuscles(exById(DATA, i.exerciseId)?.pattern ?? '')[muscle] ?? 0) > 0).map(i => i.name)))] : [];

  return (
    <div>
      <div className="top"><h1>Progress</h1></div>
      <div className="grid3">
        <button className="ringcell" data-testid="workout-count"><b>{weekCount}/{weekGoal}</b><span>Workouts</span></button>
        <button className="ringcell" onClick={() => setLevelOpen(true)}><Ring value={Math.round(100 * lvl.into / lvl.need)} size={54} text={String(lvl.level)} /><b>Lv {lvl.level}</b><span>{xp} XP</span></button>
        <button className="ringcell" onClick={() => go({ name: 'profile' })}><b>{profile.bodyweight || '—'}</b><span>{profile.units}</span></button>
      </div>
      <div className="card">
        <div className="between"><b>Streak</b><span className="muted">{streakWeeks(state, date)} week{streakWeeks(state, date) === 1 ? '' : 's'}</span></div>
        <div className="dayrings" style={{ marginTop: 10 }}>
          {days.map((d, i) => <button key={d} className={`day ${logged.has(d) ? 'on' : ''}`} onClick={() => { const hit = state.log.find(l => l.date === d); if (hit) go({ name: 'summary', id: hit.id }); else toast({ text: 'Nothing logged that day' }); }}><i>{DAY[i]}</i></button>)}
        </div>
        <div className="small muted" style={{ marginTop: 8 }}>{sessions} session{sessions === 1 ? '' : 's'} logged this week</div>
      </div>
      <div className="h3">Sets per muscle</div>
      <div className="grid4">
        {muscles.map(m => (
          <button key={m.name} className="ringcell" onClick={() => setMuscle(m.name)}>
            <BodyFig zone={muscleZone(m.name)} />
            <b>{m.sets}</b>
            <span>{m.name}</span>
          </button>
        ))}
      </div>
      <div className="h3">Latest</div>
      {latest.length === 0 && <div className="empty">Your finished workouts and cardio land here.</div>}
      {latest.map(l => {
        const title = l.title || l.session?.dayName || l.offplan?.type || 'Workout';
        const when = friendlyDate(l.date);
        const moves = loggedMoveCount(l);
        const detail = l.seconds != null && l.seconds < 60
          ? fmtDuration(l.seconds)
          : l.kind === 'offplan'
          ? `${fmtDuration(l.seconds, l.offplan?.minutes)}${l.distanceM ? ` · ${(l.distanceM / (profile.units === 'kg' ? 1000 : 1609.344)).toFixed(2)} ${profile.units === 'kg' ? 'km' : 'mi'}` : ''}`
          : `${l.finisherScore && l.finisherScore !== 'Unfinished' ? `${l.finisherScore} · ` : ''}${moves} logged`;
        return (
          <div key={l.id} className="alt" style={{ paddingRight: 12 }}>
            <button className="item" style={{ borderTop: 0, flex: 1, padding: 0 }} onClick={() => go({ name: 'summary', id: l.id })}>
              <div><b>{title}</b><div className="small muted">{when} · {detail}</div></div>
            </button>
            <LogMenu id={l.id} title={title} />
          </div>
        );
      })}
      <p className="small muted">{DATA.exercises.length} sandbag and functional moves in the library.</p>
      {levelOpen && <Sheet title={`Level ${lvl.level}`} onClose={() => setLevelOpen(false)}><p className="note">{xp} XP so far. You earn it from sets, time and load. {lvl.need - lvl.into} XP to the next level.</p></Sheet>}
      {muscle && <Sheet title={muscle} onClose={() => setMuscle(null)}>{muscleMoves.length ? muscleMoves.map(n => <div key={n} className="item"><b>{n}</b></div>) : <p className="note">No sets for {muscle} this week yet.</p>}</Sheet>}
    </div>
  );
}
