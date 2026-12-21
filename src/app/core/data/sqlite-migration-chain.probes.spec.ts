import { createSqlJsConnection, SqlJsConnection } from './sql-js-test-connection.test-helper';
import { SqliteRoutineRepository } from './sqlite-routine.repository';
import { DATABASE_VERSION, SCHEMA_V1, migrateDatabase } from './sqlite-schema';
import { SqliteService } from './sqlite.service';

async function userVersion(db: SqlJsConnection): Promise<number> {
  return Number((await db.query('PRAGMA user_version')).values[0]?.['user_version']);
}

function repoFor(db: SqlJsConnection): SqliteRoutineRepository {
  const sqlite = { getConnection: () => Promise.resolve(db), persist: () => Promise.resolve() };
  return new SqliteRoutineRepository(sqlite as unknown as SqliteService);
}

describe('SQLite v1->v2->v3 chain probes', () => {
  it('leaves a consistent, retryable database when the v2->v3 step fails', async () => {
    const db = await createSqlJsConnection();
    db.exec(SCHEMA_V1);
    db.exec(`INSERT INTO app_meta (key, value) VALUES ('language', 'es');`);
    const original = db.execute.bind(db);
    let versionAtSecondStep = -1;
    db.execute = async (sql: string, tx = true) => {
      if (sql.includes('CREATE TABLE IF NOT EXISTS user_preference')) {
        versionAtSecondStep = await userVersion(db);
        throw new Error('simulated crash between migration transactions');
      }
      return original(sql, tx);
    };
    await expectAsync(migrateDatabase(db)).toBeRejected();
    db.execute = original;

    expect(versionAtSecondStep).not.toBe(DATABASE_VERSION);
    expect(await userVersion(db)).not.toBe(DATABASE_VERSION);
    expect(await migrateDatabase(db)).toBeTrue();
    expect(await userVersion(db)).toBe(DATABASE_VERSION);
    expect((await repoFor(db).load()).meta['language']).toBe('es');
  });
});
