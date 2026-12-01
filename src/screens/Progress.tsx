import { useApp } from '../ctx';
import { DATA } from '../engine';
import { BodyFig, Ring } from '../icons';
import { levelFromXp, logsThisWeek, muscleZone, setsByMuscle, streakWeeks, totalXp, trainedDays, weekDates } from '../plan';
import { today as todayDate } from '../today';

const DAY = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export function Progress() {
  const { profile, state, go } = useApp();
  const date = todayDate();
  const goal = Math.max(1, profile.daysPerWeek || 1);
  const done = trainedDays(state, date);
  const xp = totalXp(state);
  const lvl = levelFromXp(xp);
  const days = weekDates(date);
  const logged = new Set(state.log.map(l => l.date));
  const muscles = setsByMuscle(state, date);
  const latest = [...state.log].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
  const weekCount = logsThisWeek(state, date).length;

  return (
    <div>
      <div className="top"><h1>Progress</h1></div>
      <div className="grid3">
        <button className="ringcell" onClick={() => go({ name: 'feed' })}><b>{Math.min(done, goal)}/{goal}</b><span>Workouts</span></button>
        <div className="ringcell"><Ring value={Math.round(100 * lvl.into / lvl.need)} size={54} text={String(lvl.level)} /><b>Lv {lvl.level}</b><span>{xp} XP</span></div>
        <button className="ringcell" onClick={() => go({ name: 'profile' })}><b>{profile.bodyweight || '—'}</b><span>{profile.units}</span></button>
      </div>
      <div className="card">
        <div className="between"><b>Streak</b><span className="muted">{streakWeeks(state, date)} week{streakWeeks(state, date) === 1 ? '' : 's'}</span></div>
        <div className="dayrings" style={{ marginTop: 10 }}>
          {days.map((d, i) => <div key={d} className={`day ${logged.has(d) ? 'on' : ''}`}><i>{DAY[i]}</i></div>)}
        </div>
        <div className="small muted" style={{ marginTop: 8 }}>{weekCount} session{weekCount === 1 ? '' : 's'} logged this week</div>
      </div>
      <div className="h3">Sets per muscle</div>
      <div className="grid4">
        {muscles.map(m => (
          <div key={m.name} className="ringcell">
            <BodyFig zone={muscleZone(m.name)} />
            <b>{m.sets}</b>
            <span>{m.name}</span>
          </div>
        ))}
      </div>
      <div className="h3">Latest</div>
      {latest.length === 0 && <div className="empty">Your finished workouts and cardio land here.</div>}
      {latest.map(l => {
        const title = l.title || l.session?.dayName || l.offplan?.type || 'Workout';
        const detail = l.kind === 'offplan'
          ? `${l.offplan?.minutes ?? 0} min${l.distanceM ? ` · ${(l.distanceM / (profile.units === 'kg' ? 1000 : 1609.344)).toFixed(2)} ${profile.units === 'kg' ? 'km' : 'mi'}` : ''}`
          : `${l.session?.blockName ?? 'Session'} · ${l.session?.items.length ?? 0} exercises`;
        return (
          <button key={l.id} className="alt" onClick={() => go({ name: 'summary', id: l.id })}>
            <div><b>{title}</b><div className="small muted">{l.date} · {detail}</div></div>
          </button>
        );
      })}
      <p className="small muted">{DATA.exercises.length} sandbag and functional moves in the library.</p>
    </div>
  );
}
