/** One logged workout as it moves between this device and the cloud. */
export interface SyncRecord {
  id: string;
  payload: unknown;
  updatedAt: string;
  deletedAt: string | null;
}

/** The profile, equipment, and week plan. Stats are derived from sessions. */
export interface SyncState {
  payload: unknown;
  updatedAt: string;
}

export interface SessionMerge {
  live: SyncRecord[];
  push: SyncRecord[];
}

function time(value: string) {
  const n = Date.parse(value);
  return Number.isNaN(n) ? 0 : n;
}

/**
 * Union by id. The newer updatedAt wins. A newer tombstone removes the workout.
 * Local rows the cloud does not already have are returned for upload, so a first
 * sign-in sends the phone's history and does not drop it.
 */
export function mergeSessions(local: SyncRecord[], remote: SyncRecord[]): SessionMerge {
  const localBy = new Map(local.map(row => [row.id, row]));
  const remoteBy = new Map(remote.map(row => [row.id, row]));
  const live: SyncRecord[] = [];
  const push: SyncRecord[] = [];
  for (const id of new Set([...localBy.keys(), ...remoteBy.keys()])) {
    const left = localBy.get(id);
    const right = remoteBy.get(id);
    let winner: SyncRecord;
    let upload = false;
    if (left && right) {
      const lt = time(left.updatedAt);
      const rt = time(right.updatedAt);
      if (lt >= rt) {
        winner = left;
        upload = lt > rt || left.deletedAt !== right.deletedAt || JSON.stringify(left.payload) !== JSON.stringify(right.payload);
      } else winner = right;
    } else if (left) {
      winner = left;
      upload = true;
    } else winner = right!;
    if (!winner.deletedAt) live.push(winner);
    if (upload) push.push(winner);
  }
  live.sort((a, b) => a.id.localeCompare(b.id));
  return { live, push };
}

/** Last write wins. A phone with no cloud row yet uploads its snapshot. */
export function mergeUserState(local: SyncState | null, remote: SyncState | null): { merged: SyncState | null; upload: boolean } {
  if (!local && !remote) return { merged: null, upload: false };
  if (local && !remote) return { merged: local, upload: true };
  if (!local && remote) return { merged: remote, upload: false };
  const lt = time(local!.updatedAt);
  const rt = time(remote!.updatedAt);
  if (lt >= rt) {
    const changed = lt > rt || JSON.stringify(local!.payload) !== JSON.stringify(remote!.payload);
    return { merged: local!, upload: changed };
  }
  return { merged: remote!, upload: false };
}

/** Web returns to this page. The Android app returns through its deep link. */
export function authRedirect(native: boolean, href: string) {
  if (native) return 'com.calebcerdhe.ballast://auth-callback';
  const url = new URL(href);
  url.hash = '';
  url.search = '';
  return url.toString();
}

export function codeFromAuthUrl(url: string) {
  try {
    return new URL(url).searchParams.get('code');
  } catch {
    return null;
  }
}
