import { DestroyRef, Injectable, Injector, effect, inject, signal, untracked } from '@angular/core';

import { AuthService } from '../auth/auth.service';
import {
  PendingChange,
  ROUTINE_REPOSITORY,
  RemoteChange,
} from '../data/routine.repository';
import {
  LAST_SYNC_META_KEY,
  SYNC_COLUMNS,
  SYNC_CURSOR_PREFIX,
  SYNC_KEYS,
  SYNC_TABLES,
  SyncTable,
} from '../data/sqlite-schema';
import { RoutineStore } from '../routine-store';
import { SYNC_REMOTE } from './sync-remote';

export type SyncErrorCode = 'offline' | 'network' | 'unknown';

const DEBOUNCE_MS = 1500;

function toIso(value: unknown): string | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  const text = String(value);
  const ms = Date.parse(text);
  return Number.isNaN(ms) ? text : new Date(ms).toISOString();
}

function toRemoteRow(change: PendingChange, userId: string): Record<string, unknown> {
  const row: Record<string, unknown> = { user_id: userId };
  for (const column of SYNC_COLUMNS[change.table]) {
    row[column] = change.row[column] ?? null;
  }
  row['updated_at'] = String(change.row['updated_at']);
  row['deleted_at'] = change.row['deleted_at'] ?? null;
  return row;
}

function toRemoteChange(table: SyncTable, row: Record<string, unknown>): RemoteChange {
  const clean: Record<string, unknown> = {};
  for (const column of SYNC_COLUMNS[table]) {
    clean[column] = row[column] ?? null;
  }
  clean['updated_at'] = toIso(row['updated_at']) ?? new Date(0).toISOString();
  clean['deleted_at'] = toIso(row['deleted_at']);
  return { table, row: clean };
}

/**
 * Sync engine: uploads pending local rows, then pulls remote changes newer than the cursor and
 * applies them with row-level last-write-wins. The local database is always the source the UI
 * reads; every operation works offline and simply stays pending until the next trigger.
 */
@Injectable({ providedIn: 'root' })
export class SyncService {
  private readonly auth = inject(AuthService);
  private readonly repository = inject(ROUTINE_REPOSITORY);
  private readonly remote = inject(SYNC_REMOTE);
  private readonly store = inject(RoutineStore);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  readonly syncing = signal(false);
  readonly pending = signal(0);
  readonly lastSyncAt = signal<string | null>(null);
  readonly error = signal<SyncErrorCode | null>(null);

  private started = false;
  private inFlight: Promise<void> | null = null;
  private rerunRequested = false;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;

  async init(): Promise<void> {
    if (this.started) {
      return;
    }
    this.started = true;

    effect(
      () => {
        const signedIn = this.auth.signedIn();
        untracked(() => {
          if (signedIn) {
            void this.refreshState();
            this.scheduleSync(0);
          } else {
            this.pending.set(0);
            this.lastSyncAt.set(null);
            this.error.set(null);
            this.rerunRequested = false;
            this.cancelScheduled();
          }
        });
      },
      { injector: this.injector },
    );

    this.repository.onLocalChange?.(() => this.handleLocalChange());
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.handleOnline);
      document.addEventListener('visibilitychange', this.handleVisibility);
    }
    this.destroyRef.onDestroy(() => {
      this.cancelScheduled();
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', this.handleOnline);
        document.removeEventListener('visibilitychange', this.handleVisibility);
      }
    });

    await this.refreshState();
    if (this.auth.signedIn()) {
      this.scheduleSync(0);
    }
  }

  /**
   * Resets this device only: waits for any in-flight sync, signs out (so nothing pending is
   * uploaded), wipes the local database and reloads the screens as a fresh install.
   * Cloud data stays untouched and comes back on the next sign-in.
   */
  async resetDevice(): Promise<void> {
    this.cancelScheduled();
    this.rerunRequested = false;
    if (this.inFlight) {
      await this.inFlight.catch(() => undefined);
    }
    await this.auth.signOut();
    await this.repository.resetLocalData();
    await this.store.reload();
  }

  /** Pushes pending rows and pulls everything newer than the stored cursor. */
  syncNow(): Promise<void> {
    if (!this.auth.signedIn()) {
      return Promise.resolve();
    }
    if (this.inFlight) {
      this.rerunRequested = true;
      return this.inFlight;
    }
    this.cancelScheduled();
    this.inFlight = this.runSync().finally(() => {
      this.inFlight = null;
      if (this.rerunRequested) {
        this.rerunRequested = false;
        void this.syncNow();
      }
    });
    return this.inFlight;
  }

  private async runSync(): Promise<void> {
    this.syncing.set(true);
    this.error.set(null);
    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        this.error.set('offline');
        return;
      }
      const userId = this.auth.session()?.user.id;
      if (!userId) {
        return;
      }
      const snapshot = await this.repository.load();

      await this.pushPending(userId);

      const pulled = await this.pullAll(snapshot.meta);
      const applied =
        pulled.changes.length > 0
          ? await this.repository.applyRemoteChanges(pulled.changes)
          : 0;

      for (const table of SYNC_TABLES) {
        const next = pulled.cursors[table];
        if (!next) {
          continue;
        }
        const key = `${SYNC_CURSOR_PREFIX}${table}`;
        const previous = snapshot.meta[key] ?? null;
        if (!previous || Date.parse(next) > Date.parse(previous)) {
          await this.repository.setMeta(key, next);
        }
      }
      if (pulled.maxUpdatedAt) {
        const previousOverall = snapshot.meta[LAST_SYNC_META_KEY] ?? null;
        if (
          !previousOverall ||
          Date.parse(pulled.maxUpdatedAt) > Date.parse(previousOverall)
        ) {
          await this.repository.setMeta(LAST_SYNC_META_KEY, pulled.maxUpdatedAt);
        }
      }
      if (applied > 0) {
        await this.store.reload();
      }
    } catch (error) {
      this.error.set(this.classifyError(error));
    } finally {
      await this.refreshState();
      this.syncing.set(false);
    }
  }

  private async pushPending(userId: string): Promise<void> {
    const pending = await this.repository.getPendingChanges();
    if (pending.length === 0) {
      return;
    }
    const byTable = new Map<SyncTable, PendingChange[]>();
    for (const change of pending) {
      const group = byTable.get(change.table) ?? [];
      group.push(change);
      byTable.set(change.table, group);
    }
    for (const table of SYNC_TABLES) {
      const group = byTable.get(table);
      if (!group || group.length === 0) {
        continue;
      }
      await this.remote.push(
        table,
        group.map((change) => toRemoteRow(change, userId)),
      );
      await this.repository.markSynced(group);
    }
  }

  private async pullAll(
    meta: Readonly<Record<string, string>>,
  ): Promise<{
    changes: RemoteChange[];
    cursors: Partial<Record<SyncTable, string>>;
    maxUpdatedAt: string | null;
  }> {
    const cursors = new Map<SyncTable, string | null>();
    for (const table of SYNC_TABLES) {
      cursors.set(table, meta[`${SYNC_CURSOR_PREFIX}${table}`] ?? null);
    }
    const changesByKey = new Map<string, RemoteChange>();
    let maxMs = Number.NEGATIVE_INFINITY;

    // A pass can miss rows written elsewhere while later tables are being read; repeat while
    // any per-table cursor advances so nothing is skipped, not even rows sharing a timestamp.
    for (let pass = 0; pass < 5; pass++) {
      let advanced = false;
      for (const table of SYNC_TABLES) {
        const since = cursors.get(table) ?? null;
        const sinceMs = since ? Date.parse(since) : Number.NEGATIVE_INFINITY;
        const rows = await this.remote.pull(table, since);
        let tableMax = sinceMs;
        for (const row of rows) {
          const change = toRemoteChange(table, row as Record<string, unknown>);
          const key = [table, ...SYNC_KEYS[table].map((column) => String(change.row[column]))].join(
            '\u0000',
          );
          changesByKey.set(key, change);
          const ms = Date.parse(String(change.row['updated_at']));
          if (!Number.isNaN(ms)) {
            if (ms > tableMax) {
              tableMax = ms;
            }
            if (ms > maxMs) {
              maxMs = ms;
            }
          }
        }
        if (Number.isFinite(tableMax) && tableMax > sinceMs) {
          cursors.set(table, new Date(tableMax).toISOString());
          advanced = true;
        }
      }
      if (!advanced) {
        break;
      }
    }

    const cursorsOut: Partial<Record<SyncTable, string>> = {};
    for (const table of SYNC_TABLES) {
      const value = cursors.get(table);
      if (value) {
        cursorsOut[table] = value;
      }
    }
    return {
      changes: [...changesByKey.values()],
      cursors: cursorsOut,
      maxUpdatedAt: Number.isFinite(maxMs) ? new Date(maxMs).toISOString() : null,
    };
  }

  private handleLocalChange(): void {
    if (!this.auth.signedIn()) {
      return;
    }
    void this.refreshPending();
    this.scheduleSync();
  }

  private handleOnline = (): void => {
    if (this.auth.signedIn()) {
      this.scheduleSync(0);
    }
  };

  private handleVisibility = (): void => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      if (this.auth.signedIn()) {
        this.scheduleSync(0);
      }
    }
  };

  private scheduleSync(delay = DEBOUNCE_MS): void {
    if (!this.auth.signedIn()) {
      return;
    }
    this.cancelScheduled();
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      void this.syncNow();
    }, delay);
  }

  private cancelScheduled(): void {
    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
  }

  private async refreshState(): Promise<void> {
    if (!this.auth.signedIn()) {
      return;
    }
    await this.refreshPending();
    try {
      const snapshot = await this.repository.load();
      this.lastSyncAt.set(snapshot.meta[LAST_SYNC_META_KEY] ?? null);
    } catch {
      // Status display only; the sync itself reports its own errors.
    }
  }

  private async refreshPending(): Promise<void> {
    if (!this.auth.signedIn()) {
      this.pending.set(0);
      return;
    }
    try {
      this.pending.set((await this.repository.getPendingChanges()).length);
    } catch {
      // Leave the previous count; a later sync will refresh it.
    }
  }

  private classifyError(error: unknown): SyncErrorCode {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return 'offline';
    }
    const message = (error instanceof Error ? error.message : String(error)).toLowerCase();
    if (message.includes('fetch') || message.includes('network')) {
      return 'network';
    }
    return 'unknown';
  }
}
