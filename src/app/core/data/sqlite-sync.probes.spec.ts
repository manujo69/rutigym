import { createSqlJsConnection, SqlJsConnection } from './sql-js-test-connection.test-helper';
import {
  DATABASE_VERSION,
  LEGACY_SYNC_TABLES,
  SCHEMA_V1,
  SYNC_TABLES,
  migrateDatabase,
} from './sqlite-schema';
import { SqliteRoutineRepository } from './sqlite-routine.repository';
import { SqliteService } from './sqlite.service';

const ISO_UTC_MS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

function repoFor(db: SqlJsConnection): SqliteRoutineRepository {
  const sqlite = {
    getConnection: () => Promise.resolve(db),
    persist: () => Promise.resolve(),
  };
  return new SqliteRoutineRepository(sqlite as unknown as SqliteService);
}

async function dump(db: SqlJsConnection, table: string): Promise<Record<string, unknown>[]> {
  return (await db.query(`SELECT * FROM ${table}`)).values;
}

function decodeBackup(hex: string): { tables: Record<string, Record<string, unknown>[]> } {
  const bytes = new Uint8Array((hex.match(/.{2}/g) ?? []).map((pair) => parseInt(pair, 16)));
  return JSON.parse(new TextDecoder().decode(bytes));
}

describe('SQLite v2 sync probes', () => {
  it('preserves tricky v1 data and an exact, SQL-safe backup when migrating', async () => {
    const db = await createSqlJsConnection();
    db.exec(SCHEMA_V1);
    db.exec(`
      INSERT INTO app_meta (key, value) VALUES ('language', 'es'), ('note', 'a''b; -- c');
      INSERT INTO plan_day (day, position) VALUES ('mon', 0), ('wed', 1);
      INSERT INTO step_day (date, steps) VALUES ('2026-12-20', 8123);
      INSERT INTO routine_name (day, name) VALUES ('mon', 'Pierna; ''dura'' -- Día 1');
      INSERT INTO routine_type (day, label) VALUES ('mon', 'PIERNA');
      INSERT INTO routine_item (day, exercise_id, series, position) VALUES
        ('mon', 'sentadilla-barra', 4, 0), ('mon', 'prensa', 2, 1);
      INSERT INTO set_log (day, exercise_id, position, reps, kg, done) VALUES
        ('mon', 'sentadilla-barra', 0, 10, 22.5, 1), ('mon', 'sentadilla-barra', 1, 8, 20, 0);
      INSERT INTO last_value (exercise_id, reps, kg) VALUES ('prensa', 12, 35.5);
      INSERT INTO workout_session (id, date, day, demo) VALUES ('2026-12-14-mon', '2026-12-14', 'mon', 1);
      INSERT INTO session_set (session_id, exercise_id, position, reps, kg, done) VALUES
        ('2026-12-14-mon', 'prensa', 0, 12, 35.5, 1);
    `);
    const before: Record<string, Record<string, unknown>[]> = {};
    for (const table of ['app_meta', ...LEGACY_SYNC_TABLES]) before[table] = await dump(db, table);

    expect(await migrateDatabase(db)).toBeTrue();
    expect(
      Number((await db.query('PRAGMA user_version')).values[0]?.['user_version']),
    ).toBe(DATABASE_VERSION);

    for (const table of LEGACY_SYNC_TABLES) {
      const rows = await dump(db, table);
      expect(rows.length).toBe(before[table].length);
      rows.forEach((row, i) => {
        for (const col of Object.keys(before[table][i])) {
          expect(row[col]).toBe(before[table][i][col]);
        }
        expect(String(row['updated_at'])).toMatch(ISO_UTC_MS);
        expect(row['deleted_at']).toBeNull();
        expect(row['sync_state']).toBe('pending');
      });
    }

    const backupHex = String(
      (await db.query(`SELECT value FROM app_meta WHERE key = 'schema_v1_backup'`)).values[0]?.[
        'value'
      ],
    );
    // No `--`, `;` or quotes: the Android plugin's SQL splitter cannot cut the literal.
    expect(backupHex).toMatch(/^[0-9a-f]+$/);
    const backup = decodeBackup(backupHex);
    for (const table of ['app_meta', ...LEGACY_SYNC_TABLES]) {
      expect(backup.tables[table]).toEqual(before[table]);
    }
    const preferences = await dump(db, 'user_preference');
    expect(preferences.map((row) => row['key'])).toEqual(['language']);
    expect(preferences[0]['value']).toBe('es');
    expect(preferences[0]['sync_state']).toBe('pending');
    expect(await migrateDatabase(db)).toBeFalse();
  });

  it('leaves rows, schema and version untouched when the last migration step fails', async () => {
    const db = await createSqlJsConnection();
    db.exec(SCHEMA_V1);
    db.exec(`
      INSERT INTO app_meta (key, value) VALUES ('language', 'es');
      INSERT INTO plan_day (day, position) VALUES ('mon', 0);
      INSERT INTO set_log (day, exercise_id, position, reps, kg, done) VALUES ('mon', 'prensa', 0, 10, 40, 1);
      ALTER TABLE session_set ADD COLUMN sync_state TEXT;
    `);
    const beforeRows: Record<string, Record<string, unknown>[]> = {};
    for (const table of LEGACY_SYNC_TABLES) beforeRows[table] = await dump(db, table);
    const beforeSchema = (await db.query(`SELECT name, sql FROM sqlite_master ORDER BY name`))
      .values;

    await expectAsync(migrateDatabase(db)).toBeRejected();

    expect(Number((await db.query('PRAGMA user_version')).values[0]?.['user_version'])).toBe(0);
    for (const table of LEGACY_SYNC_TABLES) expect(await dump(db, table)).toEqual(beforeRows[table]);
    expect((await db.query(`SELECT name, sql FROM sqlite_master ORDER BY name`)).values).toEqual(
      beforeSchema,
    );
    expect(
      (await db.query(`SELECT * FROM app_meta WHERE key = 'schema_v1_backup'`)).values.length,
    ).toBe(0);
  });

  it('does not bump timestamps or sync state on unchanged saves for any repository method', async () => {
    const db = await createSqlJsConnection();
    await migrateDatabase(db);
    const repo = repoFor(db);
    const plan = () =>
      repo.savePlan(['mon', 'tue'], {
        mon: [
          { exerciseId: 'prensa', series: 3 },
          { exerciseId: 'remo', series: 4 },
        ],
        tue: [{ exerciseId: 'sentadilla', series: 2 }],
      });
    const routine = () =>
      repo.saveRoutine('mon', [
        { exerciseId: 'prensa', series: 3 },
        { exerciseId: 'remo', series: 4 },
      ]);
    const sets = () =>
      repo.saveSets('mon', 'prensa', [{ reps: 10, kg: 40, done: true }]);
    const sessions = () =>
      repo.replaceSessions([
        {
          id: 'a',
          date: '2026-12-14',
          day: 'mon',
          exercises: [
            { exerciseId: 'prensa', sets: [{ reps: 10, kg: 40, done: true }] },
          ],
        },
      ]);

    await plan();
    await routine();
    await repo.saveRoutineName('mon', 'Pierna');
    await repo.saveRoutineType('mon', 'PIERNA');
    await sets();
    await repo.saveLastValue('prensa', { reps: 10, kg: 40 });
    await repo.saveSteps('2026-12-20', 5000);
    await sessions();
    await repo.markSynced(await repo.getPendingChanges());
    expect(await repo.getPendingChanges()).toEqual([]);

    await plan();
    await routine();
    await repo.saveRoutineName('mon', '  Pierna  ');
    await repo.saveRoutineType('mon', 'PIERNA');
    await sets();
    await repo.saveLastValue('prensa', { reps: 10, kg: 40 });
    await repo.saveSteps('2026-12-20', 5000);
    await sessions();
    expect(await repo.getPendingChanges()).toEqual([]);
  });

  it('protects newer edits from stale markSynced and does not re-bump repeated tombstones', async () => {
    const db = await createSqlJsConnection();
    await migrateDatabase(db);
    const repo = repoFor(db);
    await repo.saveSteps('2026-12-20', 5000);
    const stale = await repo.getPendingChanges();
    await repo.saveSteps('2026-12-20', 6000);
    await repo.markSynced(stale);
    const still = await repo.getPendingChanges();
    expect(still.length).toBe(1);
    expect(Number(still[0].row['steps'])).toBe(6000);
    await repo.markSynced(still);
    expect(await repo.getPendingChanges()).toEqual([]);

    await repo.savePlan(['mon'], { mon: [{ exerciseId: 'prensa', series: 3 }] });
    await repo.saveRoutineName('mon', 'Pierna');
    await repo.saveSets('mon', 'prensa', [
      { reps: 10, kg: 40, done: true },
      { reps: 8, kg: 40, done: false },
    ]);
    await repo.replaceSessions([
      {
        id: 'a',
        date: '2026-12-14',
        day: 'mon',
        exercises: [
          { exerciseId: 'prensa', sets: [{ reps: 10, kg: 40, done: true }] },
        ],
      },
    ]);
    await repo.markSynced(await repo.getPendingChanges());

    await repo.saveRoutineName('mon', '');
    await repo.saveSets('mon', 'prensa', [{ reps: 10, kg: 40, done: true }]);
    await repo.deleteDayLogs('mon');
    await repo.savePlan([], {});
    await repo.replaceSessions([]);
    const pending = await repo.getPendingChanges();
    expect(pending.length).toBe(7);
    for (const change of pending) expect(change.row['deleted_at']).toMatch(ISO_UTC_MS);
    expect((await dump(db, 'set_log')).length).toBe(2);
    expect((await dump(db, 'workout_session')).length).toBe(1);
    expect((await repo.load()).sessions).toEqual([]);

    await repo.markSynced(pending);
    await repo.deleteDayLogs('mon');
    await repo.saveRoutineName('mon', '');
    await repo.clearPlan();
    expect(await repo.getPendingChanges()).toEqual([]);
  });
});
