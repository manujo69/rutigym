import { InjectionToken } from '@angular/core';

import { SupabaseClientService } from '../auth/supabase-client.service';
import { SYNC_KEYS, SyncTable } from '../data/sqlite-schema';

export type RemoteRow = Readonly<Record<string, unknown>>;

/** Transport boundary for the sync engine: Supabase in production, an in-memory fake in specs. */
export interface SyncRemote {
  push(table: SyncTable, rows: readonly RemoteRow[]): Promise<void>;
  /** All rows of the table with `updated_at > since` (or every row when `since` is null). */
  pull(table: SyncTable, since: string | null): Promise<readonly RemoteRow[]>;
}

export const SYNC_REMOTE = new InjectionToken<SyncRemote>('SyncRemote');

const PAGE_SIZE = 500;

export class SupabaseSyncRemote implements SyncRemote {
  constructor(private readonly supabase: SupabaseClientService) {}

  async push(table: SyncTable, rows: readonly RemoteRow[]): Promise<void> {
    if (rows.length === 0) {
      return;
    }
    const { error } = await this.supabase.client
      .from(table)
      .upsert(rows as never, { onConflict: ['user_id', ...SYNC_KEYS[table]].join(',') });
    if (error) {
      throw new Error(error.message);
    }
  }

  async pull(table: SyncTable, since: string | null): Promise<readonly RemoteRow[]> {
    const rows: RemoteRow[] = [];
    for (let from = 0; ; from += PAGE_SIZE) {
      let query = this.supabase.client.from(table).select('*');
      if (since) {
        query = query.gt('updated_at', since);
      }
      query = query.order('updated_at', { ascending: true });
      for (const column of SYNC_KEYS[table]) {
        query = query.order(column, { ascending: true });
      }
      const { data, error } = await query.range(from, from + PAGE_SIZE - 1);
      if (error) {
        throw new Error(error.message);
      }
      const page = (data ?? []) as RemoteRow[];
      rows.push(...page);
      if (page.length < PAGE_SIZE) {
        break;
      }
    }
    return rows;
  }
}
