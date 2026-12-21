import initSqlJs, { SqlJsDatabase, SqlJsStatic } from 'sql.js';

let sqlPromise: Promise<SqlJsStatic> | null = null;

/**
 * Minimal in-memory SQLite connection with the same surface the repository and migration
 * runner use, backed by the real sql.js engine so the SQL is actually executed in specs.
 */
export class SqlJsConnection {
  constructor(private readonly db: SqlJsDatabase) {}

  async execute(statements: string, transaction = true): Promise<void> {
    if (!transaction) {
      this.db.exec(statements);
      return;
    }
    this.db.run('BEGIN');
    try {
      this.db.exec(statements);
      this.db.run('COMMIT');
    } catch (error) {
      this.db.run('ROLLBACK');
      throw error;
    }
  }

  async run(statement: string, values: unknown[] = []): Promise<void> {
    this.db.run(statement, values);
  }

  async query(statement: string, values: unknown[] = []): Promise<{ values: Record<string, unknown>[] }> {
    const stmt = this.db.prepare(statement);
    try {
      stmt.bind(values);
      const rows: Record<string, unknown>[] = [];
      while (stmt.step()) {
        rows.push(stmt.getAsObject());
      }
      return { values: rows };
    } finally {
      stmt.free();
    }
  }

  /** Helper for specs: runs raw multi-statement SQL without transaction wrapping. */
  exec(sql: string): void {
    this.db.exec(sql);
  }
}

export async function createSqlJsConnection(): Promise<SqlJsConnection> {
  sqlPromise ??= initSqlJs({ locateFile: (file: string) => `assets/${file}` });
  const SQL = await sqlPromise;
  return new SqlJsConnection(new SQL.Database());
}
