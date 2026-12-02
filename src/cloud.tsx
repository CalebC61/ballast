import { useEffect, useRef, useState } from 'react';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useApp } from './ctx';
import type { AppState, LogEntry, Profile } from './engine';
import { recordLoggedWorkout } from './logbook';
import { isNativeApp } from './native';
import { authRedirect, codeFromAuthUrl, mergeSessions, mergeUserState, type SyncRecord, type SyncState } from './sync';
import type { WeekPlan } from './week';

const URL = import.meta.env.VITE_SUPABASE_URL || 'https://tovyoouyagrjterbwomf.supabase.co';
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_IHgJZfYcZbd3YOL33zgy_g_mcl2a58m';
const META_KEY = 'ballast.sync';

interface Meta {
  sessions: Record<string, { updatedAt: string; deletedAt: string | null; fingerprint: string }>;
  stateUpdatedAt: string;
  stateFingerprint: string;
  lastSyncedAt: string | null;
}

interface Slice {
  profile: Profile;
  state: AppState;
  week: WeekPlan | null;
  setProfile: (profile: Profile) => void;
  setState: (state: AppState) => void;
  setWeek: (week: WeekPlan | null) => void;
  toast: (toast: { text: string }) => void;
}

interface DeviceBlob {
  profile: Profile | null;
  week: WeekPlan | null;
  workouts: AppState['workouts'];
  weightLog: AppState['weightLog'];
}

let client: SupabaseClient | null = null;
let skipLocal = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

function supabase() {
  if (!client) {
    client = createClient(URL, KEY, {
      auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true, autoRefreshToken: true },
    });
  }
  return client;
}

function emptyMeta(): Meta {
  return { sessions: {}, stateUpdatedAt: new Date(0).toISOString(), stateFingerprint: '', lastSyncedAt: null };
}

function loadMeta(): Meta {
  try {
    const raw = localStorage.getItem(META_KEY);
    return raw ? { ...emptyMeta(), ...JSON.parse(raw) as Meta } : emptyMeta();
  } catch {
    return emptyMeta();
  }
}

function saveMeta(meta: Meta) {
  localStorage.setItem(META_KEY, JSON.stringify(meta));
  window.dispatchEvent(new Event('ballast-synced'));
}

function legacyStamp(entry: LogEntry) {
  const day = entry.date?.slice(0, 10) || '1970-01-01';
  return `${day}T12:00:00.000Z`;
}

function blobOf(slice: Slice): DeviceBlob {
  return {
    profile: slice.profile,
    week: slice.week,
    workouts: slice.state.workouts ?? [],
    weightLog: slice.state.weightLog ?? [],
  };
}

/** Refresh local timestamps. Returns false when nothing changed since the last call. */
function capture(slice: Slice) {
  const meta = loadMeta();
  const now = new Date().toISOString();
  let changed = false;
  const seen = new Set<string>();
  for (const entry of slice.state.log) {
    seen.add(entry.id);
    const fingerprint = JSON.stringify(entry);
    const prev = meta.sessions[entry.id];
    if (!prev) {
      meta.sessions[entry.id] = { updatedAt: legacyStamp(entry), deletedAt: null, fingerprint };
      changed = true;
    } else if (prev.deletedAt || prev.fingerprint !== fingerprint) {
      meta.sessions[entry.id] = { updatedAt: now, deletedAt: null, fingerprint };
      changed = true;
    }
  }
  for (const [id, prev] of Object.entries(meta.sessions)) {
    if (seen.has(id) || prev.deletedAt) continue;
    meta.sessions[id] = { ...prev, updatedAt: now, deletedAt: now };
    changed = true;
  }
  const fingerprint = JSON.stringify(blobOf(slice));
  if (meta.stateFingerprint !== fingerprint) {
    meta.stateFingerprint = fingerprint;
    meta.stateUpdatedAt = meta.stateUpdatedAt && meta.stateUpdatedAt !== new Date(0).toISOString() ? now : now;
    changed = true;
  }
  if (changed) saveMeta(meta);
  return changed;
}

function localRecords(): { sessions: SyncRecord[]; state: SyncState } {
  const meta = loadMeta();
  const sessions = Object.entries(meta.sessions).map(([id, row]) => ({
    id,
    payload: row.deletedAt ? {} : JSON.parse(row.fingerprint) as LogEntry,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt,
  }));
  return { sessions, state: { payload: JSON.parse(meta.stateFingerprint || '{}') as DeviceBlob, updatedAt: meta.stateUpdatedAt } };
}

function remember(records: SyncRecord[], state: SyncState) {
  const meta = loadMeta();
  for (const row of records) {
    const previous = meta.sessions[row.id];
    meta.sessions[row.id] = {
      updatedAt: row.updatedAt,
      deletedAt: row.deletedAt,
      fingerprint: row.deletedAt ? (previous?.fingerprint ?? '{}') : JSON.stringify(row.payload),
    };
  }
  meta.stateUpdatedAt = state.updatedAt;
  meta.stateFingerprint = JSON.stringify(state.payload);
  saveMeta(meta);
}

function project(profile: Profile, base: AppState, entries: LogEntry[]): AppState {
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  let next: AppState = { patterns: {}, paused: {}, weekSetAdj: 0, log: [], workouts: base.workouts, weightLog: base.weightLog };
  for (const entry of sorted) {
    next = entry.kind === 'session' && entry.session && entry.results?.length
      ? recordLoggedWorkout(profile, next, entry)
      : { ...next, log: [...next.log, entry] };
  }
  return { ...next, workouts: base.workouts, weightLog: base.weightLog };
}

async function pullAll() {
  const db = supabase();
  const sessions: SyncRecord[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('sessions').select('id,payload,updated_at,deleted_at').range(from, from + 999);
    if (error) throw error;
    for (const row of data ?? []) {
      sessions.push({
        id: String(row.id),
        payload: row.payload,
        updatedAt: row.updated_at,
        deletedAt: row.deleted_at,
      });
    }
    if (!data || data.length < 1000) break;
  }
  const { data, error } = await db.from('user_state').select('payload,updated_at').maybeSingle();
  if (error) throw error;
  const state = data ? { payload: data.payload, updatedAt: data.updated_at } : null;
  return { sessions, state };
}

async function pushAll(userId: string, sessions: SyncRecord[], state: SyncState | null, uploadState: boolean) {
  const db = supabase();
  if (sessions.length) {
    const { error } = await db.from('sessions').upsert(sessions.map(row => ({
      user_id: userId,
      id: row.id,
      payload: row.payload ?? {},
      updated_at: row.updatedAt,
      deleted_at: row.deletedAt,
    })), { onConflict: 'user_id,id' });
    if (error) throw error;
  }
  if (uploadState && state) {
    const { error } = await db.from('user_state').upsert({
      user_id: userId,
      payload: state.payload,
      updated_at: state.updatedAt,
    }, { onConflict: 'user_id' });
    if (error) throw error;
  }
}

export async function syncNow(slice: Slice, announce = false) {
  const { data, error } = await supabase().auth.getSession();
  if (error || !data.session) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  capture(slice);
  try {
    const remote = await pullAll();
    const local = localRecords();
    const sessions = mergeSessions(local.sessions, remote.sessions);
    const state = mergeUserState(local.state, remote.state);
    const blob = (state.merged?.payload ?? {}) as DeviceBlob;
    const profile = state.upload || !blob.profile ? slice.profile : blob.profile;
    const base: AppState = {
      ...slice.state,
      workouts: blob.workouts ?? slice.state.workouts,
      weightLog: blob.weightLog ?? slice.state.weightLog,
    };
    const nextState = project(profile, base, sessions.live.map(row => row.payload as LogEntry));
    const records = [...sessions.live, ...sessions.push.filter(row => row.deletedAt)];
    skipLocal++;
    remember(records, state.merged ?? local.state);
    if (!state.upload && blob.profile) slice.setProfile(blob.profile);
    if (!state.upload && blob.week) slice.setWeek(blob.week);
    slice.setState(nextState);
    await pushAll(data.session.user.id, sessions.push, state.merged, state.upload);
    const meta = loadMeta();
    meta.lastSyncedAt = new Date().toISOString();
    saveMeta(meta);
  } catch (err) {
    if (announce) slice.toast({ text: err instanceof Error ? err.message : 'Sync will retry when you are online.' });
  }
}

function schedule(slice: Slice) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { void syncNow(slice); }, 800);
}

export function onLocalChange(slice: Slice) {
  if (skipLocal > 0) { skipLocal--; return; }
  if (!capture(slice)) return;
  schedule(slice);
}

export async function signInWithGoogle() {
  const redirectTo = authRedirect(isNativeApp(), window.location.href);
  const { data, error } = await supabase().auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, skipBrowserRedirect: isNativeApp() },
  });
  if (error) throw error;
  if (isNativeApp() && data.url) await Browser.open({ url: data.url });
}

export async function finishNativeAuth(url: string) {
  if (!url.startsWith('com.calebcerdhe.ballast://auth-callback')) return;
  const code = codeFromAuthUrl(url);
  if (!code) return;
  const { error } = await supabase().auth.exchangeCodeForSession(code);
  try { await Browser.close(); } catch { /* the browser may already be closed */ }
  if (error) throw error;
}

export async function signOut(keepLocal = true) {
  await supabase().auth.signOut();
  if (keepLocal) return;
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith('ballast.') || key.startsWith('sb-')) localStorage.removeItem(key);
  }
  location.reload();
}

export function lastSyncedAt() {
  return loadMeta().lastSyncedAt;
}

export function startCloud(read: () => Slice) {
  const db = supabase();
  void db.auth.getSession().then(({ data }) => { if (data.session) void syncNow(read()); }).catch(() => {});
  const { data } = db.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_IN' && session) void syncNow(read());
  });
  const show = () => { if (document.visibilityState === 'visible') void syncNow(read()); };
  const online = () => { void syncNow(read()); };
  document.addEventListener('visibilitychange', show);
  window.addEventListener('online', online);
  let removeNative: (() => void) | undefined;
  if (isNativeApp()) {
    void App.addListener('appUrlOpen', ({ url }) => { void finishNativeAuth(url).then(() => syncNow(read())); });
    void App.addListener('appStateChange', ({ isActive }) => { if (isActive) void syncNow(read()); })
      .then(handle => { removeNative = () => { void handle.remove(); }; });
  }
  return () => {
    data.subscription.unsubscribe();
    document.removeEventListener('visibilitychange', show);
    window.removeEventListener('online', online);
    removeNative?.();
  };
}

export function CloudSync() {
  const app = useApp();
  const ref = useRef(app);
  ref.current = app;
  const slice = (): Slice => ({
    profile: ref.current.profile,
    state: ref.current.state,
    week: ref.current.week,
    setProfile: profile => ref.current.setProfile(profile),
    setState: state => ref.current.setState(state),
    setWeek: week => ref.current.setWeek(week),
    toast: ref.current.toast,
  });
  useEffect(() => startCloud(slice), []);
  useEffect(() => { onLocalChange(slice()); }, [app.profile, app.state, app.week]);
  return null;
}

export function AccountCard() {
  const app = useApp();
  const [email, setEmail] = useState<string | null>(null);
  const [synced, setSynced] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let stop = false;
    void supabase().auth.getSession().then(({ data }) => { if (!stop) setEmail(data.session?.user.email ?? null); }).catch(() => {});
    const { data } = supabase().auth.onAuthStateChange((_event, session) => setEmail(session?.user.email ?? null));
    const refresh = () => setSynced(lastSyncedAt());
    refresh();
    window.addEventListener('ballast-synced', refresh);
    return () => { stop = true; data.subscription.unsubscribe(); window.removeEventListener('ballast-synced', refresh); };
  }, []);
  const slice = (): Slice => ({
    profile: app.profile,
    state: app.state,
    week: app.week,
    setProfile: app.setProfile,
    setState: app.setState,
    setWeek: app.setWeek,
    toast: app.toast,
  });
  return (
    <div className="card">
      {email ? (
        <>
          <b>{email}</b>
          <p className="small muted" data-testid="last-synced">Last synced: {synced ? new Date(synced).toLocaleString() : 'not yet'}</p>
          <div className="row">
            <button type="button" className="ghost" data-testid="sync-now" disabled={busy} onClick={() => { setBusy(true); void syncNow(slice(), true).finally(() => setBusy(false)); }}>Sync now</button>
            <button type="button" className="ghost" data-testid="sign-out" onClick={() => setAsk(true)}>Sign out</button>
          </div>
        </>
      ) : (
        <>
          <p className="small muted">Sign in to keep workouts on your other devices. This phone still works without an account.</p>
          <button type="button" className="primary" data-testid="sign-in-google" onClick={() => { void signInWithGoogle().catch(err => app.toast({ text: err instanceof Error ? err.message : 'Google sign-in failed.' })); }}>Sign in with Google</button>
        </>
      )}
      {ask && (
        <>
          <button className="backdrop" aria-label="Close" onClick={() => setAsk(false)} />
          <div className="modal" role="dialog" aria-label="Sign out">
            <h2>Sign out</h2>
            <p className="note">Keep data on this device?</p>
            <div className="actions">
              <button type="button" className="ghost" onClick={() => setAsk(false)}>Cancel</button>
              <button type="button" className="primary" data-testid="sign-out-keep" onClick={() => { setAsk(false); void signOut(true); }}>Keep data</button>
            </div>
            <button type="button" className="item danger" onClick={() => { setAsk(false); void signOut(false); }}>Remove from this device</button>
          </div>
        </>
      )}
    </div>
  );
}
