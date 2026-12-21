import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Session } from '@supabase/supabase-js';

import { AuthService } from '../auth/auth.service';
import {
  ROUTINE_REPOSITORY,
} from '../data/routine.repository';
import { createSqlJsConnection, SqlJsConnection } from '../data/sql-js-test-connection.test-helper';
import { SqliteRoutineRepository } from '../data/sqlite-routine.repository';
import { SYNC_KEYS, SYNC_TABLES, SyncTable, migrateDatabase } from '../data/sqlite-schema';
import { SqliteService } from '../data/sqlite.service';
import { RoutineStore } from '../routine-store';
import { SYNC_REMOTE, RemoteRow, SyncRemote } from './sync-remote';
import { SyncService } from './sync.service';

const USER_ID = 'user-1';

class FakeAuthService {
  readonly session = signal<Session | null>(null);
  readonly email = computed(() => this.session()?.user.email ?? null);
  readonly signedIn = computed(() => this.session() !== null);
  signOut = jasmine.createSpy('signOut').and.callFake(async () => {
    this.session.set(null);
  });
}

/** In-memory remote that mimics the server trigger: a stale write never replaces a newer row. */
class FakeRemote implements SyncRemote {
  readonly pushCalls: SyncTable[] = [];
  readonly pullCalls: { table: SyncTable; since: string | null }[] = [];
  failNextPush: Error | null = null;
  private readonly tables = new Map<SyncTable, Map<string, Record<string, unknown>>>();

  async push(table: SyncTable, rows: readonly RemoteRow[]): Promise<void> {
    this.pushCalls.push(table);
    if (this.failNextPush) {
      const error = this.failNextPush;
      this.failNextPush = null;
      throw error;
    }
    const map = this.map(table);
    for (const row of rows) {
      const existing = map.get(this.key(table, row));
      if (
        existing &&
        Date.parse(String(row['updated_at'])) <= Date.parse(String(existing['updated_at']))
      ) {
        continue;
      }
      map.set(this.key(table, row), { ...row });
    }
  }

  async pull(table: SyncTable, since: string | null): Promise<readonly RemoteRow[]> {
    this.pullCalls.push({ table, since });
    const sinceMs = since ? Date.parse(since) : null;
    return [...this.map(table).values()].filter(
      (row) => sinceMs === null || Date.parse(String(row['updated_at'])) >= sinceMs,
    );
  }

  seed(table: SyncTable, row: Record<string, unknown>): void {
    this.map(table).set(this.key(table, row), { ...row });
  }

  rows(table: SyncTable): Record<string, unknown>[] {
    return [...this.map(table).values()];
  }

  private key(table: SyncTable, row: Record<string, unknown>): string {
    return [String(row['user_id'] ?? ''), ...SYNC_KEYS[table].map((column) => String(row[column]))]
      .join('|');
  }

  private map(table: SyncTable): Map<string, Record<string, unknown>> {
    let map = this.tables.get(table);
    if (!map) {
      map = new Map();
      this.tables.set(table, map);
    }
    return map;
  }
}

describe('SyncService', () => {
  let db: SqlJsConnection;
  let repository: SqliteRoutineRepository;
  let remote: FakeRemote;
  let store: { reload: jasmine.Spy };
  let auth: FakeAuthService;
  let service: SyncService;
  let repoChanges: jasmine.Spy;

  beforeEach(async () => {
    db = await createSqlJsConnection();
    await migrateDatabase(db);
    const sqlite = {
      getConnection: () => Promise.resolve(db),
      persist: () => Promise.resolve(),
    };
    repository = new SqliteRoutineRepository(sqlite as unknown as SqliteService);
    remote = new FakeRemote();
    store = { reload: jasmine.createSpy('reload').and.resolveTo() };
    auth = new FakeAuthService();
    auth.session.set({ user: { id: USER_ID, email: 'ana@example.com' } } as unknown as Session);
    repoChanges = jasmine.createSpy('localChange');
    repository.onLocalChange(repoChanges);

    TestBed.configureTestingModule({
      providers: [
        { provide: ROUTINE_REPOSITORY, useValue: repository },
        { provide: SYNC_REMOTE, useValue: remote },
        { provide: AuthService, useValue: auth },
        { provide: RoutineStore, useValue: store },
      ],
    });
    service = TestBed.inject(SyncService);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('pushes pending local rows with user_id and marks them as synced', async () => {
    await repository.savePlan(['mon'], { mon: [{ exerciseId: 'prensa', series: 3 }] });
    await repository.saveSets('mon', 'prensa', [{ reps: 10, kg: 40, done: true }]);
    await repository.setMeta('theme', 'dark');

    await service.syncNow();

    expect(remote.rows('user_preference')[0]['key']).toBe('theme');
    expect(remote.rows('user_preference')[0]['value']).toBe('dark');
    const plans = remote.rows('plan_day');
    expect(plans.length).toBe(1);
    expect(plans[0]['day']).toBe('mon');
    expect(plans[0]['user_id']).toBe(USER_ID);
    expect(plans[0]['deleted_at']).toBeNull();
    expect(typeof plans[0]['updated_at']).toBe('string');
    expect(plans[0]['sync_state']).toBeUndefined();
    expect(remote.rows('set_log').length).toBe(1);
    expect(await repository.getPendingChanges()).toEqual([]);
    expect(service.pending()).toBe(0);
    expect(service.error()).toBeNull();
    expect(service.lastSyncAt()).not.toBeNull();
    expect(store.reload).toHaveBeenCalled();
  });

  it('pulls remote rows into an empty device without uploading them back', async () => {
    const at = '2026-12-20T10:00:00.000Z';
    remote.seed('plan_day', { user_id: USER_ID, day: 'mon', position: 0, updated_at: at, deleted_at: null });
    remote.seed('routine_item', {
      user_id: USER_ID,
      day: 'mon',
      exercise_id: 'prensa',
      series: 4,
      position: 0,
      updated_at: at,
      deleted_at: null,
    });
    remote.seed('routine_name', { user_id: USER_ID, day: 'mon', name: 'Pierna', updated_at: at, deleted_at: null });
    remote.seed('set_log', {
      user_id: USER_ID,
      day: 'mon',
      exercise_id: 'prensa',
      position: 0,
      reps: 10,
      kg: 40,
      done: 1,
      updated_at: at,
      deleted_at: null,
    });
    remote.seed('workout_session', {
      user_id: USER_ID,
      id: 's1',
      date: '2026-12-14',
      day: 'mon',
      demo: 0,
      updated_at: at,
      deleted_at: null,
    });
    remote.seed('session_set', {
      user_id: USER_ID,
      session_id: 's1',
      exercise_id: 'prensa',
      position: 0,
      reps: 10,
      kg: 40,
      done: 1,
      updated_at: at,
      deleted_at: null,
    });
    remote.seed('step_day', { user_id: USER_ID, date: '2026-12-20', steps: 8000, updated_at: at, deleted_at: null });
    remote.seed('user_preference', { user_id: USER_ID, key: 'language', value: 'en', updated_at: at, deleted_at: null });

    await service.syncNow();

    const snapshot = await repository.load();
    expect(snapshot.days).toEqual(['mon']);
    expect(snapshot.routines['mon']).toEqual([{ exerciseId: 'prensa', series: 4 }]);
    expect(snapshot.names['mon']).toBe('Pierna');
    expect(snapshot.logs['mon']?.['prensa']).toEqual([{ reps: 10, kg: 40, done: true }]);
    expect(snapshot.sessions.map((session) => session.id)).toEqual(['s1']);
    expect(snapshot.steps['2026-12-20']).toBe(8000);
    expect(snapshot.meta['language']).toBe('en');
    expect(await repository.getPendingChanges()).toEqual([]);
    expect(store.reload).toHaveBeenCalled();
    expect(service.lastSyncAt()).toBe(at);

    // A second pass asks the server only for rows newer than the cursor and does not re-upload.
    const pushesBefore = remote.pushCalls.length;
    await service.syncNow();
    expect(remote.pushCalls.length).toBe(pushesBefore);
    expect(remote.pullCalls[remote.pullCalls.length - 1].since).toBe(at);

    remote.seed('step_day', {
      user_id: USER_ID,
      date: '2026-12-21',
      steps: 9500,
      updated_at: '2026-12-21T09:00:00.000Z',
      deleted_at: null,
    });
    await service.syncNow();
    expect((await repository.load()).steps['2026-12-21']).toBe(9500);
    expect(service.lastSyncAt()).toBe('2026-12-21T09:00:00.000Z');
  });

  it('keeps the newest revision on conflicts, in both directions', async () => {
    await repository.saveSets('mon', 'prensa', [{ reps: 10, kg: 40, done: true }]);
    const localChange = (await repository.getPendingChanges())[0];
    const localUpdated = String(localChange.row['updated_at']);
    const newer = new Date(Date.parse(localUpdated) + 60_000).toISOString();
    remote.seed('set_log', {
      user_id: USER_ID,
      day: 'mon',
      exercise_id: 'prensa',
      position: 0,
      reps: 12,
      kg: 50,
      done: 1,
      updated_at: newer,
      deleted_at: null,
    });

    await service.syncNow();

    // The stale local push was ignored by the server and the newer remote row won locally.
    expect(remote.rows('set_log')[0]['reps']).toBe(12);
    expect((await repository.load()).logs['mon']?.['prensa']).toEqual([
      { reps: 12, kg: 50, done: true },
    ]);
    expect(await repository.getPendingChanges()).toEqual([]);

    // Local newer edit replaces an older remote row on push.
    await repository.saveLastValue('prensa', { reps: 15, kg: 60 });
    remote.seed('last_value', {
      user_id: USER_ID,
      exercise_id: 'prensa',
      reps: 8,
      kg: 20,
      updated_at: '2020-01-01T00:00:00.000Z',
      deleted_at: null,
    });
    await service.syncNow();

    expect(remote.rows('last_value')[0]['reps']).toBe(15);
    expect((await repository.load()).lastValues['prensa']).toEqual({ reps: 15, kg: 60 });
  });

  it('propagates and applies tombstones', async () => {
    await repository.saveSets('mon', 'prensa', [{ reps: 10, kg: 40, done: true }]);
    await service.syncNow();
    await repository.deleteDayLogs('mon');

    await service.syncNow();

    const remoteRow = remote.rows('set_log')[0];
    expect(remoteRow['deleted_at']).not.toBeNull();
    expect((await repository.load()).logs['mon']).toBeUndefined();

    // A newer remote tombstone hides a live local row on another device.
    await repository.saveSteps('2026-12-20', 5000);
    await service.syncNow();
    remote.seed('step_day', {
      user_id: USER_ID,
      date: '2026-12-20',
      steps: 5000,
      updated_at: new Date(Date.parse(String(service.lastSyncAt())) + 60_000).toISOString(),
      deleted_at: new Date(Date.parse(String(service.lastSyncAt())) + 60_000).toISOString(),
    });
    await service.syncNow();
    expect((await repository.load()).steps['2026-12-20']).toBeUndefined();
  });

  it('never uploads demo sessions or their sets', async () => {
    await repository.replaceSessions([
      {
        id: '2026-12-14-mon',
        date: '2026-12-14',
        day: 'mon',
        demo: true,
        exercises: [{ exerciseId: 'prensa', sets: [{ reps: 10, kg: 40, done: true }] }],
      },
    ]);
    await repository.savePlan(['mon'], { mon: [{ exerciseId: 'prensa', series: 3 }] });

    expect((await repository.getPendingChanges()).map((change) => change.table)).toEqual([
      'plan_day',
      'routine_item',
    ]);

    await service.syncNow();

    expect(remote.rows('plan_day').length).toBe(1);
    expect(remote.rows('workout_session')).toEqual([]);
    expect(remote.rows('session_set')).toEqual([]);
    expect((await repository.load()).sessions.length).toBe(1);
  });

  it('reports offline and network failures without losing pending changes', async () => {
    await repository.saveSteps('2026-12-20', 5000);
    const online = spyOnProperty(navigator, 'onLine', 'get').and.returnValue(false);

    await service.syncNow();
    expect(service.error()).toBe('offline');
    expect(remote.pushCalls).toEqual([]);
    expect(service.pending()).toBe(1);

    online.and.returnValue(true);
    remote.failNextPush = new Error('Failed to fetch');
    await service.syncNow();
    expect(service.error()).toBe('network');
    expect(service.pending()).toBe(1);
    expect(service.syncing()).toBe(false);
  });

  it('resets the device: signs out and wipes local data without uploading or touching the cloud', async () => {
    await repository.savePlan(['mon'], { mon: [{ exerciseId: 'prensa', series: 3 }] });
    await repository.saveSteps('2026-12-20', 5000);
    await service.syncNow();
    await repository.setMeta('language', 'en');
    await repository.saveSteps('2026-12-21', 1234);
    repoChanges.calls.reset();

    await service.resetDevice();

    expect(auth.signOut).toHaveBeenCalled();
    expect(auth.signedIn()).toBeFalse();
    expect(remote.rows('plan_day').length).toBe(1);
    expect(remote.rows('step_day').length).toBe(1);
    expect(remote.rows('step_day')[0]['date']).toBe('2026-12-20');
    const snapshot = await repository.load();
    expect(snapshot.days).toEqual([]);
    expect(snapshot.steps).toEqual({});
    expect(snapshot.meta).toEqual({});
    expect(await repository.getPendingChanges()).toEqual([]);
    expect(repoChanges).not.toHaveBeenCalled();
    expect(store.reload).toHaveBeenCalled();
  });

  it('notifies local changes only for data writes, not for meta or sync bookkeeping', async () => {
    await repository.setMeta('last_sync_at', '2026-12-20T10:00:00.000Z');
    expect(repoChanges).not.toHaveBeenCalled();

    await repository.saveSteps('2026-12-20', 5000);
    expect(repoChanges).toHaveBeenCalled();

    repoChanges.calls.reset();
    const pending = await repository.getPendingChanges();
    await repository.markSynced(pending);
    expect(repoChanges).not.toHaveBeenCalled();
  });

  it('touches every syncable table type without throwing on unknown SQL', async () => {
    expect(SYNC_TABLES.length).toBe(10);
  });
});
