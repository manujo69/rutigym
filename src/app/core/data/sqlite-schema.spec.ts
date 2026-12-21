import { createSqlJsConnection, SqlJsConnection } from './sql-js-test-connection.test-helper';
import { DATABASE_VERSION, SCHEMA_V1, SYNC_TABLES, migrateDatabase } from './sqlite-schema';

async function userVersion(db: SqlJsConnection): Promise<number> {
  const result = await db.query('PRAGMA user_version');
  return Number(result.values[0]?.['user_version'] ?? -1);
}

async function columns(db: SqlJsConnection, table: string): Promise<string[]> {
  const result = await db.query(`PRAGMA table_info(${table})`);
  return result.values.map((row) => String(row['name']));
}

function decodeBackup(hex: string): { tables: Record<string, Record<string, unknown>[]> } {
  const bytes = new Uint8Array((hex.match(/.{2}/g) ?? []).map((pair) => parseInt(pair, 16)));
  return JSON.parse(new TextDecoder().decode(bytes));
}

async function seedV1(db: SqlJsConnection): Promise<void> {
  db.exec(SCHEMA_V1);
  db.exec(`
    INSERT INTO app_meta (key, value) VALUES ('language', 'es');
    INSERT INTO plan_day (day, position) VALUES ('mon', 0), ('wed', 1);
    INSERT INTO step_day (date, steps) VALUES ('2026-12-20', 8000);
    INSERT INTO routine_name (day, name) VALUES ('mon', 'Pierna');
    INSERT INTO routine_type (day, label) VALUES ('mon', 'PIERNA');
    INSERT INTO routine_item (day, exercise_id, series, position) VALUES
      ('mon', 'sentadilla-barra', 3, 0), ('mon', 'prensa', 2, 1);
    INSERT INTO set_log (day, exercise_id, position, reps, kg, done) VALUES
      ('mon', 'sentadilla-barra', 0, 10, 20, 1), ('mon', 'sentadilla-barra', 1, 8, 22.5, 0);
    INSERT INTO last_value (exercise_id, reps, kg) VALUES ('sentadilla-barra', 10, 20);
    INSERT INTO workout_session (id, date, day, demo) VALUES ('2026-12-14-mon', '2026-12-14', 'mon', 0);
    INSERT INTO session_set (session_id, exercise_id, position, reps, kg, done) VALUES
      ('2026-12-14-mon', 'sentadilla-barra', 0, 10, 20, 1);
  `);
}

describe('sqlite schema migrations', () => {
  it('creates schema v2 from scratch on an empty database', async () => {
    const db = await createSqlJsConnection();

    await migrateDatabase(db);

    expect(await userVersion(db)).toBe(DATABASE_VERSION);
    for (const table of SYNC_TABLES) {
      expect(await columns(db, table)).toEqual(
        jasmine.arrayContaining(['updated_at', 'deleted_at', 'sync_state']),
      );
    }
    expect(await columns(db, 'app_meta')).toEqual(['key', 'value']);
  });

  it('migrates a v1 database keeping every row, timestamping it as pending and saving a backup', async () => {
    const db = await createSqlJsConnection();
    await seedV1(db);

    await migrateDatabase(db);

    expect(await userVersion(db)).toBe(DATABASE_VERSION);
    const languageRow = (
      await db.query(`SELECT value FROM user_preference WHERE key = 'language'`)
    ).values[0];
    expect(languageRow?.['value']).toBe('es');
    expect((await db.query(`SELECT * FROM app_meta WHERE key = 'language'`)).values.length).toBe(0);

    const backupRow = (await db.query(`SELECT value FROM app_meta WHERE key = 'schema_v1_backup'`))
      .values[0];
    const backupHex = String(backupRow?.['value']);
    // Hex keeps the migration SQL free of `--`, `;` and quotes the Android splitter would mangle.
    expect(backupHex).toMatch(/^[0-9a-f]+$/);
    const backup = decodeBackup(backupHex);
    expect(backup.tables['plan_day'].length).toBe(2);
    expect(backup.tables['set_log'].length).toBe(2);
    expect(backup.tables['workout_session'][0]['id']).toBe('2026-12-14-mon');
    expect(backup.tables['workout_session'][0]['updated_at']).toBeUndefined();

    for (const table of SYNC_TABLES) {
      const rows = (await db.query(`SELECT * FROM ${table}`)).values;
      for (const row of rows) {
        expect(typeof row['updated_at']).toBe('string');
        expect(String(row['updated_at'])).not.toBe('');
        expect(row['deleted_at']).toBeNull();
        expect(row['sync_state']).toBe('pending');
      }
    }

    const sets = (await db.query('SELECT * FROM set_log ORDER BY position')).values;
    expect(sets.length).toBe(2);
    expect(sets[1]['kg']).toBe(22.5);
    expect(sets[1]['done']).toBe(0);
    const steps = (await db.query('SELECT * FROM step_day')).values[0];
    expect(Number(steps?.['steps'])).toBe(8000);
  });

  it('is idempotent once the database is on v2', async () => {
    const db = await createSqlJsConnection();
    await seedV1(db);
    await migrateDatabase(db);
    await db.run(`UPDATE plan_day SET updated_at = '2020-01-01T00:00:00.000Z', sync_state = 'synced'`);

    await migrateDatabase(db);

    const rows = (await db.query('SELECT updated_at, sync_state FROM plan_day')).values;
    expect(rows.every((row) => row['updated_at'] === '2020-01-01T00:00:00.000Z')).toBeTrue();
    expect(rows.every((row) => row['sync_state'] === 'synced')).toBeTrue();
  });

  it('rolls back the whole migration when one statement fails', async () => {
    const db = await createSqlJsConnection();
    await seedV1(db);
    // A pre-existing v2 column on a later table makes one ALTER fail midway through the script.
    await db.run('ALTER TABLE routine_name ADD COLUMN updated_at TEXT');

    await expectAsync(migrateDatabase(db)).toBeRejected();

    expect(await userVersion(db)).toBe(0);
    expect(await columns(db, 'plan_day')).not.toContain('updated_at');
    expect(await columns(db, 'routine_item')).not.toContain('sync_state');
    const backup = await db.query(`SELECT value FROM app_meta WHERE key = 'schema_v1_backup'`);
    expect(backup.values.length).toBe(0);
  });
});
