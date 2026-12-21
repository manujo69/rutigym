import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Session } from '@supabase/supabase-js';

import { AuthService } from '../auth/auth.service';
import { ROUTINE_REPOSITORY } from '../data/routine.repository';
import { createSqlJsConnection, SqlJsConnection } from '../data/sql-js-test-connection.test-helper';
import { SqliteRoutineRepository } from '../data/sqlite-routine.repository';
import { SYNC_KEYS, SyncTable, migrateDatabase } from '../data/sqlite-schema';
import { SqliteService } from '../data/sqlite.service';
import { RoutineStore } from '../routine-store';
import { SYNC_REMOTE, RemoteRow, SyncRemote } from './sync-remote';
import { SyncService } from './sync.service';

class FakeAuthService {
  readonly session = signal<Session | null>(null);
  readonly email = computed(() => this.session()?.user.email ?? null);
  readonly signedIn = computed(() => this.session() !== null);
}

class FakeRemote implements SyncRemote {
  readonly pushCalls: SyncTable[] = [];
  failNextPush: Error | null = null;
  onPush: ((table: SyncTable, rows: readonly RemoteRow[]) => Promise<void> | void) | null = null;
  onPull: ((table: SyncTable, since: string | null) => Promise<void> | void) | null = null;
  private readonly tables = new Map<SyncTable, Map<string, Record<string, unknown>>>();

  async push(table: SyncTable, rows: readonly RemoteRow[]): Promise<void> {
    this.pushCalls.push(table);
    if (this.failNextPush) {
      const error = this.failNextPush;
      this.failNextPush = null;
      throw error;
    }
    if (this.onPush) await this.onPush(table, rows);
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
    if (this.onPull) await this.onPull(table, since);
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

interface Device {
  db: SqlJsConnection;
  repo: SqliteRoutineRepository;
  service: SyncService;
}

async function device(remote: FakeRemote, userId = 'user-1'): Promise<Device> {
  TestBed.resetTestingModule();
  const db = await createSqlJsConnection();
  await migrateDatabase(db);
  const sqlite = {
    getConnection: () => Promise.resolve(db),
    persist: () => Promise.resolve(),
  };
  const repo = new SqliteRoutineRepository(sqlite as unknown as SqliteService);
  const auth = new FakeAuthService();
  auth.session.set({ user: { id: userId, email: `${userId}@example.com` } } as unknown as Session);
  TestBed.configureTestingModule({
    providers: [
      { provide: ROUTINE_REPOSITORY, useValue: repo },
      { provide: SYNC_REMOTE, useValue: remote },
      { provide: AuthService, useValue: auth },
      { provide: RoutineStore, useValue: { reload: () => Promise.resolve() } },
    ],
  });
  const service = TestBed.inject(SyncService);
  return { db, repo, service };
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('T4 sync engine probes', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('S3/S4: a clock-behind local edit still converges with the other device', async () => {
    const remote = new FakeRemote();
    const future = new Date(Date.now() + 5_000).toISOString();
    remote.seed('step_day', {
      user_id: 'user-1',
      date: '2026-12-20',
      steps: 9000,
      updated_at: future,
      deleted_at: null,
    });
    const b = await device(remote);
    await b.service.syncNow();
    expect((await b.repo.load()).steps['2026-12-20']).toBe(9000);
    expect(b.service.lastSyncAt()).toBe(future);

    await b.repo.saveSteps('2026-12-20', 5000);
    await b.service.syncNow();

    // The edit made after pulling is strictly newer than everything the device had seen.
    expect(remote.rows('step_day')[0]['steps']).toBe(5000);
    expect((await b.repo.load()).steps['2026-12-20']).toBe(5000);
    expect(await b.repo.getPendingChanges()).toEqual([]);
  });

  it('S3: cursor advancement must not lose a row created in an already-pulled table', async () => {
    const remote = new FakeRemote();
    const c = '2026-12-20T10:00:00.000Z';
    remote.seed('step_day', {
      user_id: 'user-1',
      date: '2026-12-20',
      steps: 100,
      updated_at: c,
      deleted_at: null,
    });
    const b = await device(remote);
    await b.service.syncNow();
    expect(b.service.lastSyncAt()).toBe(c);

    remote.seed('step_day', {
      user_id: 'user-1',
      date: '2026-12-21',
      steps: 200,
      updated_at: '2026-12-20T10:05:00.000Z',
      deleted_at: null,
    });
    remote.onPull = (table) => {
      if (table === 'step_day') {
        remote.seed('plan_day', {
          user_id: 'user-1',
          day: 'mon',
          position: 0,
          updated_at: '2026-12-20T10:02:00.000Z',
          deleted_at: null,
        });
      }
    };
    await b.service.syncNow();
    expect(b.service.lastSyncAt()).toBe('2026-12-20T10:05:00.000Z');
    expect((await b.repo.load()).days).toEqual(['mon']);
  });

  it('S3: must not skip a later-table row sharing the timestamp of an already-pulled row', async () => {
    const remote = new FakeRemote();
    const t = '2026-12-20T11:00:00.000Z';
    remote.seed('plan_day', {
      user_id: 'user-1',
      day: 'mon',
      position: 0,
      updated_at: t,
      deleted_at: null,
    });
    const b = await device(remote);
    await b.service.syncNow();
    expect((await b.repo.load()).days).toEqual(['mon']);

    remote.seed('routine_item', {
      user_id: 'user-1',
      day: 'mon',
      exercise_id: 'prensa',
      series: 3,
      position: 0,
      updated_at: t,
      deleted_at: null,
    });
    await b.service.syncNow();
    expect((await b.repo.load()).routines['mon']).toEqual([{ exerciseId: 'prensa', series: 3 }]);
  });

  it('S3: a local edit made while a slow sync is in flight must eventually auto-sync', async () => {
    const remote = new FakeRemote();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let pushStarted!: () => void;
    const started = new Promise<void>((resolve) => (pushStarted = resolve));
    remote.onPush = async () => {
      pushStarted();
      await gate;
    };
    const a = await device(remote);
    await a.repo.saveSteps('2026-12-20', 5000);
    await a.service.init();
    await started;
    await a.repo.saveSteps('2026-12-20', 6000);
    await wait(1700);
    release();
    await wait(300);
    expect(await a.repo.getPendingChanges()).toEqual([]);
    expect(remote.rows('step_day').map((row) => row['steps'])).toEqual([6000]);
  });
});
