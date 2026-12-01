import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { chime } from './chime';
import { AppProvider, useApp, type Toast } from './ctx';
import type { AppState, Profile } from './engine';
import { IconFeed, IconLibrary, IconProfile, IconProgress, IconTrain } from './icons';
import { showRestNotification } from './notify';
import { hms } from './plan';
import { fromHash, toHash, type Screen } from './route';
import { Cardio } from './screens/Cardio';
import { Save, Share, Summary } from './screens/Done';
import { Feed } from './screens/Feed';
import { Build } from './screens/Build';
import { ExerciseDetail, Library } from './screens/Library';
import { Active, Logging, Replace } from './screens/Live';
import { Overview } from './screens/Overview';
import { Onboarding, Profile as ProfileScreen } from './screens/Profile';
import { Progress } from './screens/Progress';
import { Train } from './screens/Train';
import { storageFullEvent, usePersist } from './store';
import { applyGpsFix, restIsDue, runElapsed, type GpsAnchor } from './track';
import { blankProfile, emptyState, type ActiveRun, type Today } from './today';
import type { WeekPlan } from './week';
import { useClock } from './useClock';
import { useNow } from './useNow';

export default function App() {
  const [profile, setProfile] = usePersist<Profile | null>('profile', null);
  const [state, setState] = usePersist<AppState>('state', emptyState());
  const [today, setToday] = usePersist<Today | null>('today', null);
  const [run, setRun] = usePersist<ActiveRun | null>('run', null);
  const [week, setWeek] = usePersist<WeekPlan | null>('week', null);
  const [route, setRoute] = useState<Screen>(() => fromHash(location.hash));
  const [toast, setToast] = useState<Toast | null>(null);
  const clock = useClock();

  useEffect(() => {
    const onHash = () => setRoute(fromHash(location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3400);
    return () => clearTimeout(id);
  }, [toast]);
  useEffect(() => {
    const onFull = (e: Event) => setToast({ text: (e as CustomEvent<string>).detail || 'Storage full. Export your data from Profile.' });
    window.addEventListener(storageFullEvent, onFull);
    return () => window.removeEventListener(storageFullEvent, onFull);
  }, []);
  useEffect(() => {
    const want = !!today?.startedAt || (!!run && !run.pauseAt);
    if (!want) return;
    let lock: { release?: () => void } | undefined;
    let gone = false;
    const request = () => {
      if (document.visibilityState !== 'visible') { lock?.release?.(); lock = undefined; return; }
      navigator.wakeLock?.request('screen').then(l => { if (!gone) lock = l; }).catch(() => {});
    };
    request();
    document.addEventListener('visibilitychange', request);
    return () => { gone = true; document.removeEventListener('visibilitychange', request); lock?.release?.(); };
  }, [today?.startedAt, run?.startedAt, run?.pauseAt]);

  const go = (s: Screen) => {
    const h = toHash(s);
    if (location.hash === h) setRoute(s);
    else location.hash = h;
  };
  const back = () => { if (history.length > 1) history.back(); else go({ name: 'train' }); };
  const setKnownProfile: Dispatch<SetStateAction<Profile>> = (action) => {
    setProfile(prev => {
      const base = prev ?? blankProfile();
      return typeof action === 'function' ? action(base) : action;
    });
  };

  if (!profile) return <Onboarding onSave={setProfile} />;

  const showNav = route.name === 'train' || route.name === 'progress' || route.name === 'feed' || route.name === 'library' || (route.name === 'profile' && !route.section);

  return (
    <AppProvider value={{ profile, setProfile: setKnownProfile, state, setState, today, setToday, run, setRun, week, setWeek, route, go, back, clock, toast: t => setToast(t) }}>
      <div className="app">
        <GpsTracker />
        <div className="pad">
          <RunBanner />
          {route.name === 'train' && <Train />}
          {route.name === 'progress' && <Progress />}
          {route.name === 'feed' && <Feed />}
          {route.name === 'library' && <Library />}
          {route.name === 'profile' && <ProfileScreen />}
          {route.name === 'overview' && <Overview />}
          {route.name === 'active' && <Active />}
          {route.name === 'logging' && <Logging />}
          {route.name === 'replace' && <Replace />}
          {route.name === 'save' && <Save />}
          {route.name === 'summary' && <Summary />}
          {route.name === 'share' && <Share />}
          {route.name === 'cardio' && <Cardio />}
          {route.name === 'exercise' && <ExerciseDetail />}
          {route.name === 'manual' && <Build />}
        </div>
        <RestWatcher />
        {toast && (
          <div className="toast" role="status">
            <span>{toast.text}</span>
            {toast.undo && <button className="linkish" onClick={() => { toast.undo?.(); setToast(null); }}>Undo</button>}
          </div>
        )}
        {showNav && (
          <nav className="nav">
            <button data-testid="nav-train" className={route.name === 'train' ? 'on' : ''} onClick={() => go({ name: 'train' })}><IconTrain />Train</button>
            <button data-testid="nav-progress" className={route.name === 'progress' ? 'on' : ''} onClick={() => go({ name: 'progress' })}><IconProgress />Progress</button>
            <button data-testid="nav-feed" className={route.name === 'feed' ? 'on' : ''} onClick={() => go({ name: 'feed' })}><IconFeed />Feed</button>
            <button data-testid="nav-library" className={route.name === 'library' ? 'on' : ''} onClick={() => go({ name: 'library' })}><IconLibrary />Library</button>
            <button data-testid="nav-profile" className={route.name === 'profile' ? 'on' : ''} onClick={() => go({ name: 'profile' })}><IconProfile />Profile</button>
          </nav>
        )}
      </div>
    </AppProvider>
  );
}

function RestWatcher() {
  const app = useApp();
  const until = app.today?.restUntil;
  const live = useRef(app);
  const fired = useRef(0);
  useEffect(() => { live.current = app; });
  useEffect(() => {
    if (!until) return;
    const fire = () => {
      if (!restIsDue(until, Date.now(), fired.current)) return;
      fired.current = until;
      const { today: t, profile, toast, setToday } = live.current;
      chime();
      navigator.vibrate?.([180, 80, 180]);
      const name = t?.restFor || 'this set';
      toast({ text: `Rest for ${name} is up` });
      if (profile.notify && document.hidden && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        void showRestNotification(`Rest for ${name} is up`);
      }
      setToday(cur => cur && cur.restUntil === until ? { ...cur, restUntil: undefined, restFor: undefined } : cur);
    };
    const left = (until ?? 0) - Date.now();
    if (left <= 0) { fire(); return; }
    const id = setTimeout(fire, left);
    const onVis = () => { if (restIsDue(until, Date.now(), fired.current)) fire(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearTimeout(id); document.removeEventListener('visibilitychange', onVis); };
  }, [until]);
  return null;
}

function RunBanner() {
  const { run, route, go } = useApp();
  const now = useNow(!!run && !run.pauseAt);
  if (!run || route.name === 'cardio') return null;
  const label = run.kind === 'hiit' ? 'Intervals' : run.kind[0].toUpperCase() + run.kind.slice(1);
  return (
    <button className="runban" onClick={() => go({ name: 'cardio' })}>
      <span>{label} in progress</span>
      <b>{hms(runElapsed(run, now))}</b>
    </button>
  );
}

function GpsTracker() {
  const { run, setRun } = useApp();
  const paused = useRef(false);
  const anchor = useRef<GpsAnchor | null>(null);
  paused.current = !!run?.pauseAt;
  useEffect(() => {
    if (!run || run.kind === 'hiit' || !navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(pos => {
      const fix = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy ?? 999, t: pos.timestamp || Date.now() };
      const step = applyGpsFix(anchor.current, fix, paused.current);
      anchor.current = step.anchor;
      if (step.added > 0) setRun(r => r ? { ...r, meters: r.meters + step.added } : r);
    }, () => {}, { enableHighAccuracy: true, maximumAge: 2000 });
    return () => navigator.geolocation.clearWatch(id);
  }, [run?.startedAt, run?.kind, setRun]);
  return null;
}
