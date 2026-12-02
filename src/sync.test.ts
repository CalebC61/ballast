import { describe, expect, it } from 'vitest';
import { authRedirect, codeFromAuthUrl, mergeSessions, mergeUserState, type SyncRecord, type SyncState } from './sync';

const session = (id: string, updatedAt: string, deletedAt: string | null = null, name = id): SyncRecord => ({
  id,
  payload: { id, date: '2026-11-02', kind: 'session', title: name },
  updatedAt,
  deletedAt,
});

describe('cloud merge', () => {
  it('unions sessions and uploads only the local ones on a first sign-in', () => {
    const local = [session('a', '2026-11-02T12:00:00.000Z', null, 'Legs'), session('b', '2026-11-03T12:00:00.000Z', null, 'Push')];
    const plan = mergeSessions(local, []);
    expect(plan.live.map(row => row.id).sort()).toEqual(['a', 'b']);
    expect(plan.push.map(row => row.id).sort()).toEqual(['a', 'b']);
    expect(plan.live.map(row => (row.payload as { title: string }).title).sort()).toEqual(['Legs', 'Push']);
  });

  it('keeps the newer copy and does not drop either side', () => {
    const older = session('a', '2026-11-01T12:00:00.000Z', null, 'Old');
    const newer = session('a', '2026-11-05T12:00:00.000Z', null, 'New');
    const remoteWins = mergeSessions([older], [newer]);
    expect((remoteWins.live[0].payload as { title: string }).title).toBe('New');
    expect(remoteWins.push).toHaveLength(0);
    const localWins = mergeSessions([newer], [older]);
    expect((localWins.live[0].payload as { title: string }).title).toBe('New');
    expect(localWins.push.map(row => row.id)).toEqual(['a']);
    const both = mergeSessions(
      [session('local-only', '2026-11-02T12:00:00.000Z'), newer],
      [session('remote-only', '2026-11-04T12:00:00.000Z'), older],
    );
    expect(both.live.map(row => row.id).sort()).toEqual(['a', 'local-only', 'remote-only']);
  });

  it('lets a newer tombstone delete a workout and ignores a stale one', () => {
    const live = session('a', '2026-11-02T12:00:00.000Z', null, 'Legs');
    const tomb = session('a', '2026-11-06T12:00:00.000Z', '2026-11-06T12:00:00.000Z');
    const removed = mergeSessions([live], [tomb]);
    expect(removed.live).toHaveLength(0);
    expect(removed.push).toHaveLength(0);
    const pushed = mergeSessions([tomb], [live]);
    expect(pushed.live).toHaveLength(0);
    expect(pushed.push.map(row => row.deletedAt)).toEqual(['2026-11-06T12:00:00.000Z']);
    const stale = session('a', '2026-11-01T12:00:00.000Z', '2026-11-01T12:00:00.000Z');
    const kept = mergeSessions([live], [stale]);
    expect(kept.live).toHaveLength(1);
    expect((kept.live[0].payload as { title: string }).title).toBe('Legs');
  });

  it('uploads local state on the first sign-in and keeps the newer snapshot', () => {
    const local: SyncState = { payload: { profile: { name: 'Caleb' }, week: { days: 4 } }, updatedAt: '2026-11-02T12:00:00.000Z' };
    const first = mergeUserState(local, null);
    expect(first.upload).toBe(true);
    expect(first.merged).toEqual(local);
    const remote: SyncState = { payload: { profile: { name: 'Cloud' }, week: { days: 3 } }, updatedAt: '2026-11-08T12:00:00.000Z' };
    const cloudWins = mergeUserState(local, remote);
    expect(cloudWins.upload).toBe(false);
    expect(cloudWins.merged).toEqual(remote);
    const localNewer = mergeUserState({ ...local, updatedAt: '2026-11-09T12:00:00.000Z' }, remote);
    expect(localNewer.upload).toBe(true);
    expect((localNewer.merged?.payload as { profile: { name: string } }).profile.name).toBe('Caleb');
  });

  it('sends the web app back to its own page and the Android app through its deep link', () => {
    expect(authRedirect(false, 'https://calebc61.github.io/ballast/#train')).toBe('https://calebc61.github.io/ballast/');
    expect(authRedirect(true, 'https://localhost/')).toBe('com.calebcerdhe.ballast://auth-callback');
    expect(codeFromAuthUrl('com.calebcerdhe.ballast://auth-callback?code=abc123')).toBe('abc123');
  });
});
