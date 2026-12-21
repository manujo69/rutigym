import { Injectable } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { CapacitorSQLite, SQLiteConnection, SQLiteDBConnection } from '@capacitor-community/sqlite';

import { DATABASE_VERSION, migrateDatabase } from './sqlite-schema';

export const DATABASE_NAME = 'rutigym';

/** Owns the single SQLite connection and creates the schema on first use. */
@Injectable({ providedIn: 'root' })
export class SqliteService {
  private readonly sqlite = new SQLiteConnection(CapacitorSQLite);
  private connectionPromise: Promise<SQLiteDBConnection> | null = null;

  getConnection(): Promise<SQLiteDBConnection> {
    this.connectionPromise ??= this.open();
    return this.connectionPromise;
  }

  /**
   * Flushes the in-memory database into IndexedDB (web only). Native SQLite writes are already
   * durable, so this is a no-op there.
   */
  async persist(): Promise<void> {
    if (Capacitor.getPlatform() === 'web') {
      await this.sqlite.saveToStore(DATABASE_NAME);
    }
  }

  private async open(): Promise<SQLiteDBConnection> {
    // On the web the plugin is backed by jeep-sqlite + sql.js; the wasm lives in /assets.
    if (Capacitor.getPlatform() === 'web') {
      await this.sqlite.initWebStore();
    }

    const existing = await this.sqlite.isConnection(DATABASE_NAME, false);
    const connection = existing.result
      ? await this.sqlite.retrieveConnection(DATABASE_NAME, false)
      : await this.sqlite.createConnection(
          DATABASE_NAME,
          false,
          'no-encryption',
          DATABASE_VERSION,
          false,
        );

    await connection.open();
    if (await migrateDatabase(connection)) {
      await this.persist();
    }
    return connection;
  }
}
