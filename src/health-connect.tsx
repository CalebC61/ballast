import { useEffect, useState } from 'react';
import { registerPlugin } from '@capacitor/core';
import { App } from '@capacitor/app';
import { useApp } from './ctx';
import type { LogEntry } from './engine';
import { exerciseFromLog, recordsOf, type HealthIds } from './health';
import { IconBack } from './icons';
import { isNativeApp, openExternal } from './native';

const PLAY_STORE = 'https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata';

interface HealthConnectPlugin {
  availability(): Promise<{ status: 'available' | 'unavailable' | 'update' }>;
  permissions(): Promise<{ granted: boolean }>;
  connect(): Promise<{ granted: boolean }>;
  disconnect(): Promise<void>;
  insert(options: { exerciseType: string; title: string; start: string; end: string; distanceM?: number; kcal?: number; clientId: string }): Promise<{ sessionId?: string; distanceId?: string; caloriesId?: string }>;
  remove(options: { records: { kind: string; id: string }[] }): Promise<void>;
  heartRate(options: { start: string; end: string }): Promise<{ avg?: number; max?: number }>;
}

class HealthConnectWeb implements HealthConnectPlugin {
  async availability() { return { status: 'unavailable' as const }; }
  async permissions() { return { granted: false }; }
  async connect() { return { granted: false }; }
  async disconnect() {}
  async insert() { return {}; }
  async remove() {}
  async heartRate() { return {}; }
}

const HealthConnect = registerPlugin<HealthConnectPlugin>('HealthConnect', {
  web: () => new HealthConnectWeb(),
});

function todayKey(now = Date.now()) {
  const date = new Date(now);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Write the finished workout when Health Connect is connected. Returns null on the web or when it cannot. */
export async function publishWorkout(entry: LogEntry, body: { bodyweight: number; units: 'lb' | 'kg' }): Promise<HealthIds | null> {
  if (!isNativeApp()) return null;
  const seconds = entry.seconds ?? ((entry.offplan?.minutes ?? entry.session?.minutes ?? 0) * 60);
  const startedAt = entry.date.slice(0, 10) === todayKey() && seconds > 0 ? new Date(Date.now() - seconds * 1000).toISOString() : undefined;
  const draft = exerciseFromLog(entry, body, startedAt);
  if (!draft) return null;
  try {
    const perm = await HealthConnect.permissions();
    if (!perm.granted) return null;
    const ids = await HealthConnect.insert({ ...draft, clientId: entry.id });
    if (!ids.sessionId) return null;
    return { sessionId: ids.sessionId, distanceId: ids.distanceId, caloriesId: ids.caloriesId, start: draft.start, end: draft.end };
  } catch {
    return null;
  }
}

export async function forgetWorkout(health: HealthIds | undefined) {
  if (!isNativeApp() || !health) return;
  try {
    await HealthConnect.remove({ records: recordsOf(health) });
  } catch { /* a missing record should not block deleting the workout */ }
}

export function rememberHealth(setLog: (id: string, health: HealthIds) => void, entry: LogEntry, body: { bodyweight: number; units: 'lb' | 'kg' }) {
  void publishWorkout(entry, body).then(health => { if (health) setLog(entry.id, health); });
}

/** Health Connect opens this URL from its privacy-policy link. */
export function watchPrivacyLink(open: () => void) {
  if (!isNativeApp()) return () => {};
  const take = (url?: string) => { if (url?.startsWith('com.calebcerdhe.ballast://privacy')) open(); };
  void App.getLaunchUrl().then(result => take(result?.url));
  const handle = App.addListener('appUrlOpen', event => take(event.url));
  return () => { void handle.then(listener => listener.remove()); };
}

export function HealthConnectRow() {
  const { toast, go } = useApp();
  const [status, setStatus] = useState<'loading' | 'available' | 'unavailable' | 'update'>('loading');
  const [granted, setGranted] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!isNativeApp()) return;
    let stop = false;
    void HealthConnect.availability().then(async result => {
      if (stop) return;
      setStatus(result.status);
      if (result.status === 'available') {
        const perm = await HealthConnect.permissions();
        if (!stop) setGranted(perm.granted);
      }
    }).catch(() => { if (!stop) setStatus('unavailable'); });
    return () => { stop = true; };
  }, []);
  if (!isNativeApp() || status === 'loading') return null;
  const subtitle = granted
    ? 'Connected'
    : status === 'update'
      ? 'Health Connect needs an update'
      : status === 'unavailable'
        ? 'Health Connect isn\'t on this phone'
        : 'Save finished workouts';
  async function connect() {
    setBusy(true);
    try {
      const result = await HealthConnect.connect();
      setGranted(result.granted);
      if (!result.granted) toast({ text: 'Health Connect permission is needed to save workouts.' });
    } catch (err) {
      toast({ text: err instanceof Error ? err.message : 'Health Connect isn\'t available on this phone.' });
    } finally {
      setBusy(false);
    }
  }
  async function disconnect() {
    setBusy(true);
    try {
      await HealthConnect.disconnect();
      setGranted(false);
    } catch (err) {
      toast({ text: err instanceof Error ? err.message : 'Could not disconnect Health Connect.' });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="healthrow" data-testid="health-connect">
      <div className="mid">
        <b>Health Connect</b>
        <div className="small muted">{subtitle}</div>
      </div>
      {granted ? (
        <button type="button" className="ghost" data-testid="health-disconnect" disabled={busy} onClick={() => { void disconnect(); }}>Disconnect</button>
      ) : status === 'available' ? (
        <button type="button" className="ghost" data-testid="health-connect-button" disabled={busy} onClick={() => { void connect(); }}>Connect</button>
      ) : (
        <button type="button" className="ghost" onClick={() => { void openExternal(PLAY_STORE); }}>Install</button>
      )}
      <button type="button" className="linkish" onClick={() => go({ name: 'privacy' })}>Privacy</button>
    </div>
  );
}

export function PrivacyScreen() {
  const { back } = useApp();
  return (
    <div>
      <div className="top"><button className="back" aria-label="Back" onClick={back}><IconBack /></button><h1>Privacy</h1></div>
      <p className="note">Ballast asks Health Connect for only what a finished workout needs.</p>
      <p className="note">When you save a workout, Ballast writes an exercise session: the type of work, the start and end, and the day's name. Runs and rucks also include the distance you logged. Active calories are written only when your body weight is set, from a standard estimate of the work and the time. Otherwise calories are left out.</p>
      <p className="note">If you allow it, Ballast reads heart rate during that session and shows the average and the max on the summary. It does not read heart rate at any other time.</p>
      <p className="note">Nothing is written until you connect. Disconnect stops new writes. Deleting a workout removes the matching Health Connect record. The copy on this phone stays until you delete it.</p>
    </div>
  );
}

export function HeartRateNote({ health }: { health?: HealthIds }) {
  const [line, setLine] = useState('');
  useEffect(() => {
    if (!isNativeApp() || !health?.start || !health.end) return;
    let stop = false;
    void HealthConnect.heartRate({ start: health.start, end: health.end }).then(result => {
      if (stop || result.avg == null && result.max == null) return;
      const parts = [result.avg != null ? `${result.avg} avg` : '', result.max != null ? `${result.max} max` : ''].filter(Boolean);
      setLine(parts.join(' · '));
    }).catch(() => {});
    return () => { stop = true; };
  }, [health?.start, health?.end]);
  if (!line) return null;
  return <p className="note" data-testid="summary-heart">Heart rate {line}</p>;
}
