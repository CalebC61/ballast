import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { chime } from './chime';
import { AppProvider, useApp, type Toast } from './ctx';
import type { AppState, Profile } from './engine';
import { IconFeed, IconLibrary, IconProfile, IconProgress, IconTrain } from './icons';
import { fromHash, toHash, type Screen } from './route';
import { Cardio } from './screens/Cardio';
import { Save, Share, Summary } from './screens/Done';
import { Feed } from './screens/Feed';
import { ExerciseDetail, Library, Manual } from './screens/Library';
import { Active, Logging, Replace } from './screens/Live';
import { Overview } from './screens/Overview';
import { Onboarding, Profile as ProfileScreen } from './screens/Profile';
import { Progress } from './screens/Progress';
import { Train } from './screens/Train';
import { usePersist } from './store';
import { blankProfile, emptyState, type Today } from './today';
import { useClock } from './useClock';

export default function App() {
  const [profile, setProfile] = usePersist<Profile | null>('profile', null);
  const [state, setState] = usePersist<AppState>('state', emptyState());
  const [today, setToday] = usePersist<Today | null>('today', null);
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
    if (!today?.startedAt) return;
    let lock: { release?: () => void } | undefined;
    navigator.wakeLock?.request('screen').then(l => { lock = l; }).catch(() => {});
    return () => { lock?.release?.(); };
  }, [today?.startedAt]);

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
    <AppProvider value={{ profile, setProfile: setKnownProfile, state, setState, today, setToday, route, go, back, clock, toast: t => setToast(t) }}>
      <div className="app">
        <div className="pad">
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
          {route.name === 'manual' && <Manual />}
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
    const run = () => {
      if (fired.current === until) return;
      fired.current = until;
      const { today: t, profile, toast, setToday } = live.current;
      chime();
      navigator.vibrate?.([180, 80, 180]);
      const name = t?.restFor || 'this set';
      toast({ text: `Rest for ${name} is up` });
      if (profile.notify && document.hidden && 'Notification' in window && Notification.permission === 'granted') {
        new Notification('Ballast', { body: `Rest for ${name} is up` });
      }
      setToday(cur => cur && cur.restUntil === until ? { ...cur, restUntil: undefined, restFor: undefined } : cur);
    };
    const left = until - Date.now();
    if (left <= 0) { run(); return; }
    const id = setTimeout(run, left);
    const onVis = () => { if (Date.now() >= until) run(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearTimeout(id); document.removeEventListener('visibilitychange', onVis); };
  }, [until]);
  return null;
}
