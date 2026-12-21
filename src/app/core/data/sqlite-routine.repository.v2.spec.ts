import { createSqlJsConnection, SqlJsConnection } from './sql-js-test-connection.test-helper';
import { SCHEMA_V1, SYNC_TABLES, migrateDatabase } from './sqlite-schema';
import { SqliteRoutineRepository } from './sqlite-routine.repository';
import { SqliteService } from './sqlite.service';

interface Harness {
  readonly db: SqlJsConnection;
  readonly repository: SqliteRoutineRepository;
}

async function createHarness(): Promise<Harness> {
  const db = await createSqlJsConnection();
  await migrateDatabase(db);
  const sqlite = {
    getConnection: () => Promise.resolve(db),
    persist: () => Promise.resolve(),
  };
  return { db, repository: new SqliteRoutineRepository(sqlite as unknown as SqliteService) };
}

const ISO_UTC_MS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

describe('SqliteRoutineRepository v2 (sync bookkeeping)', () => {
  it('reads data migrated from a v1 database', async () => {
    const db = await createSqlJsConnection();
    db.exec(SCHEMA_V1);
    db.exec(`
      INSERT INTO plan_day (day, position) VALUES ('mon', 0);
      INSERT INTO routine_item (day, exercise_id, series, position) VALUES ('mon', 'prensa', 3, 0);
      INSERT INTO routine_name (day, name) VALUES ('mon', 'Pierna');
      INSERT INTO set_log (day, exercise_id, position, reps, kg, done) VALUES ('mon', 'prensa', 0, 10, 40, 1);
      INSERT INTO last_value (exercise_id, reps, kg) VALUES ('prensa', 10, 40);
      INSERT INTO step_day (date, steps) VALUES ('2026-12-20', 9000);
      INSERT INTO workout_session (id, date, day, demo) VALUES ('2026-12-14-mon', '2026-12-14', 'mon', 0);
      INSERT INTO session_set (session_id, exercise_id, position, reps, kg, done) VALUES
        ('2026-12-14-mon', 'prensa', 0, 10, 40, 1);
    `);
    await migrateDatabase(db);
    const sqlite = {
      getConnection: () => Promise.resolve(db),
      persist: () => Promise.resolve(),
    };
    const repository = new SqliteRoutineRepository(sqlite as unknown as SqliteService);

    const snapshot = await repository.load();

    expect(snapshot.days).toEqual(['mon']);
    expect(snapshot.routines['mon']).toEqual([{ exerciseId: 'prensa', series: 3 }]);
    expect(snapshot.names['mon']).toBe('Pierna');
    expect(snapshot.logs['mon']?.['prensa']).toEqual([{ reps: 10, kg: 40, done: true }]);
    expect(snapshot.lastValues['prensa']).toEqual({ reps: 10, kg: 40 });
    expect(snapshot.steps['2026-12-20']).toBe(9000);
    expect(snapshot.sessions.length).toBe(1);
    expect(snapshot.sessions[0].exercises[0].sets[0]).toEqual({ reps: 10, kg: 40, done: true });
  });

  it('timestamps every write as pending and clears only what was synced', async () => {
    const { repository, db } = await createHarness();

    await repository.savePlan(['mon'], { mon: [{ exerciseId: 'prensa', series: 3 }] });
    await repository.saveRoutineName('mon', 'Pierna');
    await repository.saveRoutineType('mon', 'PIERNA');
    await repository.saveSets('mon', 'prensa', [{ reps: 10, kg: 40, done: true }]);
    await repository.saveLastValue('prensa', { reps: 10, kg: 40 });
    await repository.saveSteps('2026-12-20', 9000);
    await repository.setMeta('theme', 'dark');
    await repository.replaceSessions([
      {
        id: '2026-12-14-mon',
        date: '2026-12-14',
        day: 'mon',
        exercises: [{ exerciseId: 'prensa', sets: [{ reps: 10, kg: 40, done: true }] }],
      },
    ]);

    const pending = await repository.getPendingChanges();
    expect(new Set(pending.map((change) => change.table))).toEqual(new Set(SYNC_TABLES));
    for (const change of pending) {
      expect(String(change.row['updated_at'])).toMatch(ISO_UTC_MS);
      expect(change.row['deleted_at']).toBeNull();
      expect(change.row['sync_state']).toBe('pending');
    }

    await repository.markSynced(pending);
    expect(await repository.getPendingChanges()).toEqual([]);
    const states = (await db.query('SELECT sync_state FROM set_log')).values;
    expect(states.every((row) => row['sync_state'] === 'synced')).toBeTrue();

    // Saving the same values again is not a change.
    await repository.saveRoutineName('mon', 'Pierna');
    await repository.saveSteps('2026-12-20', 9000);
    await repository.saveLastValue('prensa', { reps: 10, kg: 40 });
    expect(await repository.getPendingChanges()).toEqual([]);

    await repository.saveSteps('2026-12-20', 9100);
    const afterChange = await repository.getPendingChanges();
    expect(afterChange.map((change) => change.table)).toEqual(['step_day']);
    expect(Number(afterChange[0].row['steps'])).toBe(9100);
  });

  it('synchronizes theme, language and image model through user_preference', async () => {
    const { repository } = await createHarness();
    await repository.setMeta('theme', 'dark');
    await repository.setMeta('language', 'en');
    await repository.setMeta('image_model', 'woman');
    await repository.setMeta('steps_goal', '12000');

    const pending = await repository.getPendingChanges();
    expect(pending.length).toBe(3);
    expect(new Set(pending.map((change) => change.table))).toEqual(new Set(['user_preference']));
    expect(pending.map((change) => change.row['key']).sort()).toEqual([
      'image_model',
      'language',
      'theme',
    ]);
    expect((await repository.load()).meta).toEqual(
      jasmine.objectContaining({
        theme: 'dark',
        language: 'en',
        image_model: 'woman',
        steps_goal: '12000',
      }),
    );

    await repository.markSynced(pending);
    expect(await repository.getPendingChanges()).toEqual([]);
    await repository.setMeta('theme', 'dark');
    expect(await repository.getPendingChanges()).toEqual([]);
    await repository.setMeta('theme', 'light');
    expect((await repository.getPendingChanges()).length).toBe(1);
  });

  it('deletes with tombstones, hides them from load and resurrects the row on rewrite', async () => {
    const { repository, db } = await createHarness();
    await repository.saveSets('mon', 'prensa', [
      { reps: 10, kg: 40, done: true },
      { reps: 8, kg: 45, done: false },
    ]);
    await repository.markSynced(await repository.getPendingChanges());

    await repository.deleteDayLogs('mon');

    const tombstones = await repository.getPendingChanges();
    expect(tombstones.map((change) => change.table)).toEqual(['set_log', 'set_log']);
    for (const change of tombstones) {
      expect(change.row['deleted_at']).toMatch(ISO_UTC_MS);
      expect(change.row['sync_state']).toBe('pending');
    }
    expect((await db.query('SELECT * FROM set_log')).values.length).toBe(2);
    expect((await repository.load()).logs['mon']).toBeUndefined();

    await repository.markSynced(tombstones);
    await repository.saveSets('mon', 'prensa', [{ reps: 8, kg: 45, done: true }]);

    const pending = await repository.getPendingChanges();
    expect(pending.length).toBe(1);
    expect(pending[0].table).toBe('set_log');
    expect(pending[0].row['deleted_at']).toBeNull();
    expect(pending[0].row['position']).toBe(0);
    expect(pending[0].row['reps']).toBe(8);
    expect(pending[0].row['kg']).toBe(45);
    const logs = (await repository.load()).logs['mon']?.['prensa'];
    expect(logs).toEqual([{ reps: 8, kg: 45, done: true }]);
  });

  it('diffs routines and plan so unchanged rows keep their sync state', async () => {
    const { repository } = await createHarness();
    await repository.savePlan(['mon', 'tue'], {
      mon: [
        { exerciseId: 'prensa', series: 3 },
        { exerciseId: 'sentadilla', series: 4 },
      ],
      tue: [{ exerciseId: 'remo', series: 3 }],
    });
    await repository.markSynced(await repository.getPendingChanges());

    await repository.saveRoutine('mon', [{ exerciseId: 'prensa', series: 3 }]);

    const afterRoutine = await repository.getPendingChanges();
    expect(afterRoutine.length).toBe(1);
    expect(afterRoutine[0].table).toBe('routine_item');
    expect(afterRoutine[0].row['exercise_id']).toBe('sentadilla');
    expect(afterRoutine[0].row['deleted_at']).toMatch(ISO_UTC_MS);
    expect((await repository.load()).routines['mon']).toEqual([{ exerciseId: 'prensa', series: 3 }]);

    await repository.markSynced(afterRoutine);
    await repository.savePlan(['mon'], {
      mon: [{ exerciseId: 'prensa', series: 3 }],
    });

    const afterPlan = await repository.getPendingChanges();
    expect(new Set(afterPlan.map((change) => `${change.table}:${String(change.row['day'])}`))).toEqual(
      new Set(['plan_day:tue', 'routine_item:tue']),
    );
    for (const change of afterPlan) {
      expect(change.row['deleted_at']).toMatch(ISO_UTC_MS);
    }
    const snapshot = await repository.load();
    expect(snapshot.days).toEqual(['mon']);
    expect(snapshot.routines['tue']).toBeUndefined();
  });

  it('tombstones removed set positions when a list shrinks', async () => {
    const { repository } = await createHarness();
    await repository.saveSets('mon', 'prensa', [
      { reps: 10, kg: 40, done: true },
      { reps: 8, kg: 45, done: true },
      { reps: 6, kg: 50, done: false },
    ]);
    await repository.markSynced(await repository.getPendingChanges());

    await repository.saveSets('mon', 'prensa', [
      { reps: 10, kg: 40, done: true },
      { reps: 8, kg: 45, done: true },
    ]);

    const pending = await repository.getPendingChanges();
    expect(pending.length).toBe(1);
    expect(pending[0].table).toBe('set_log');
    expect(pending[0].row['position']).toBe(2);
    expect(pending[0].row['deleted_at']).toMatch(ISO_UTC_MS);
    expect((await repository.load()).logs['mon']?.['prensa'].length).toBe(2);
  });

  it('diffs sessions and their sets on replaceSessions', async () => {
    const { repository } = await createHarness();
    const session = (id: string, day: 'mon' | 'tue', kg: number) => ({
      id,
      date: '2026-12-14',
      day,
      exercises: [{ exerciseId: 'prensa', sets: [{ reps: 10, kg, done: true }] }],
    });
    await repository.replaceSessions([session('a', 'mon', 40), session('b', 'tue', 30)]);
    await repository.markSynced(await repository.getPendingChanges());

    await repository.replaceSessions([session('a', 'mon', 40), session('b', 'tue', 30)]);
    expect(await repository.getPendingChanges()).toEqual([]);

    await repository.replaceSessions([session('a', 'mon', 40)]);

    const pending = await repository.getPendingChanges();
    expect(new Set(pending.map((change) => change.table))).toEqual(
      new Set(['workout_session', 'session_set']),
    );
    expect(pending.length).toBe(2);
    const sessionRow = pending.find((change) => change.table === 'workout_session');
    expect(sessionRow?.row['id']).toBe('b');
    expect(sessionRow?.row['deleted_at']).toMatch(ISO_UTC_MS);
    expect((await repository.load()).sessions.map((item) => item.id)).toEqual(['a']);
  });

  it('tombstones the plan on clearPlan and resurrects names when set again', async () => {
    const { repository } = await createHarness();
    await repository.savePlan(['mon'], { mon: [{ exerciseId: 'prensa', series: 3 }] });
    await repository.saveRoutineName('mon', 'Pierna');
    await repository.saveRoutineType('mon', 'PIERNA');
    await repository.markSynced(await repository.getPendingChanges());

    await repository.saveRoutineName('mon', '');
    expect((await repository.load()).names['mon']).toBeUndefined();
    const deletedName = await repository.getPendingChanges();
    expect(deletedName.length).toBe(1);
    expect(deletedName[0].row['deleted_at']).toMatch(ISO_UTC_MS);
    await repository.markSynced(deletedName);

    await repository.saveRoutineName('mon', 'Pierna');
    const revived = await repository.getPendingChanges();
    expect(revived.length).toBe(1);
    expect(revived[0].row['deleted_at']).toBeNull();
    expect(revived[0].row['name']).toBe('Pierna');
    await repository.markSynced(revived);

    await repository.clearPlan();
    const snapshot = await repository.load();
    expect(snapshot.days).toEqual([]);
    expect(snapshot.routines).toEqual({});
    expect(snapshot.names).toEqual({});
    expect(snapshot.types).toEqual({});
    const cleared = await repository.getPendingChanges();
    expect(new Set(cleared.map((change) => change.table))).toEqual(
      new Set(['plan_day', 'routine_item', 'routine_name', 'routine_type']),
    );
    expect(cleared.every((change) => change.row['deleted_at'] !== null)).toBeTrue();
  });
});
