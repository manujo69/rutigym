import { Injectable } from '@angular/core';
import { SQLiteDBConnection } from '@capacitor-community/sqlite';

import {
  DAY_ORDER,
  DayKey,
  ExerciseValues,
  PlannedExercise,
  SessionLogs,
  SetEntry,
  WorkoutSession,
  clampKg,
  clampReps,
  clampSeries,
  sortDays,
} from '../models';
import {
  PendingChange,
  RemoteChange,
  RoutineMap,
  RoutineRepository,
  RoutineSnapshot,
} from './routine.repository';
import {
  SYNC_COLUMNS,
  SYNC_KEYS,
  SYNC_TABLES,
  SYNCED_META_KEYS,
  SyncTable,
} from './sqlite-schema';
import { SqliteService } from './sqlite.service';

interface DayRow {
  day: string;
}
interface StepDayRow {
  date: string;
  steps: number;
}
interface NameRow {
  day: string;
  name: string;
}
interface TypeRow {
  day: string;
  label: string;
}
interface RoutineRow {
  day: string;
  exercise_id: string;
  series: number;
}
interface SetRow {
  day: string;
  exercise_id: string;
  reps: number;
  kg: number;
  done: number;
}
interface LastValueRow {
  exercise_id: string;
  reps: number;
  kg: number;
}
interface SessionRow {
  id: string;
  date: string;
  day: string;
  demo: number;
}
interface SessionSetRow {
  session_id: string;
  exercise_id: string;
  reps: number;
  kg: number;
  done: number;
}
interface MetaRow {
  key: string;
  value: string;
}

type Row = Record<string, unknown>;

interface Statement {
  readonly sql: string;
  readonly values?: readonly unknown[];
}

function asDay(value: string): DayKey | null {
  return DAY_ORDER.includes(value as DayKey) ? (value as DayKey) : null;
}

async function queryRows(
  db: SQLiteDBConnection,
  sql: string,
  values: unknown[] = [],
): Promise<Row[]> {
  const result = await db.query(sql, values);
  return ((result.values ?? []) as Row[]).map((row) => ({ ...row }));
}

function keyOf(row: Row, columns: readonly string[]): string {
  return columns.map((column) => String(row[column])).join('\u0000');
}

/**
 * Column-wise upsert keeping the sync bookkeeping consistent. With `onlyIfChanged`, an
 * identical alive row is left untouched so its `updated_at` and `sync_state` do not move.
 */
function upsertRow(
  table: SyncTable,
  columns: readonly string[],
  keyColumns: readonly string[],
  values: readonly unknown[],
  timestamp: string,
  onlyIfChanged = false,
): Statement {
  const insertColumns = [...columns, 'updated_at', 'deleted_at', 'sync_state'].join(', ');
  const placeholders = [...columns.map(() => '?'), '?', 'NULL', "'pending'"].join(', ');
  const valueColumns = columns.filter((column) => !keyColumns.includes(column));
  const updates = [
    ...valueColumns.map((column) => `${column} = excluded.${column}`),
    'updated_at = excluded.updated_at',
    'deleted_at = NULL',
    "sync_state = 'pending'",
  ].join(', ');
  const changed = [
    ...valueColumns.map((column) => `${table}.${column} IS NOT excluded.${column}`),
    `${table}.deleted_at IS NOT NULL`,
  ].join(' OR ');

  return {
    sql: `INSERT INTO ${table} (${insertColumns}) VALUES (${placeholders})
          ON CONFLICT(${keyColumns.join(', ')}) DO UPDATE SET ${updates}${onlyIfChanged ? ` WHERE ${changed}` : ''}`,
    values: [...values, timestamp],
  };
}

function tombstoneWhere(
  table: SyncTable,
  condition: string,
  values: readonly unknown[],
  timestamp: string,
): Statement {
  return {
    sql: `UPDATE ${table} SET deleted_at = ?, updated_at = ?, sync_state = 'pending'
          WHERE ${condition} AND deleted_at IS NULL`,
    values: [timestamp, timestamp, ...values],
  };
}

function tombstoneRow(
  table: SyncTable,
  values: readonly unknown[],
  timestamp: string,
): Statement {
  const condition = SYNC_KEYS[table].map((column) => `${column} = ?`).join(' AND ');
  return tombstoneWhere(table, condition, values, timestamp);
}

function compareTimestamps(left: string, right: string): number {
  const leftMs = Date.parse(left);
  const rightMs = Date.parse(right);
  if (!Number.isNaN(leftMs) && !Number.isNaN(rightMs) && leftMs !== rightMs) {
    return leftMs - rightMs;
  }
  if (left === right) {
    return 0;
  }
  return left < right ? -1 : 1;
}

@Injectable({ providedIn: 'root' })
export class SqliteRoutineRepository implements RoutineRepository {
  private writeQueue: Promise<unknown> = Promise.resolve();
  private lastTimestamp = 0;
  private readonly localChangeListeners = new Set<() => void>();

  constructor(private readonly sqlite: SqliteService) {}

  async load(): Promise<RoutineSnapshot> {
    const db = await this.sqlite.getConnection();

    const [
      days,
      routines,
      names,
      types,
      logs,
      lastValues,
      sessions,
      sessionSets,
      steps,
      meta,
      preferences,
    ] = await Promise.all([
      db.query('SELECT day FROM plan_day WHERE deleted_at IS NULL ORDER BY position'),
      db.query(
        'SELECT day, exercise_id, series FROM routine_item WHERE deleted_at IS NULL ORDER BY day, position',
      ),
      db.query('SELECT day, name FROM routine_name WHERE deleted_at IS NULL'),
      db.query('SELECT day, label FROM routine_type WHERE deleted_at IS NULL'),
      db.query(
        `SELECT day, exercise_id, reps, kg, done FROM set_log
         WHERE deleted_at IS NULL ORDER BY day, exercise_id, position`,
      ),
      db.query('SELECT exercise_id, reps, kg FROM last_value WHERE deleted_at IS NULL'),
      db.query('SELECT id, date, day, demo FROM workout_session WHERE deleted_at IS NULL ORDER BY date, id'),
      db.query(
        `SELECT session_id, exercise_id, reps, kg, done FROM session_set
         WHERE deleted_at IS NULL ORDER BY session_id, exercise_id, position`,
      ),
      db.query('SELECT date, steps FROM step_day WHERE deleted_at IS NULL'),
      db.query('SELECT key, value FROM app_meta'),
      db.query('SELECT key, value FROM user_preference WHERE deleted_at IS NULL'),
    ]);

    const routineMap: Record<string, PlannedExercise[]> = {};
    for (const row of (routines.values ?? []) as RoutineRow[]) {
      const day = asDay(row.day);
      if (!day) {
        continue;
      }
      (routineMap[day] ??= []).push({
        exerciseId: row.exercise_id,
        series: clampSeries(Number(row.series)),
      });
    }

    const namesByDay: Record<string, string> = {};
    for (const row of (names.values ?? []) as NameRow[]) {
      const day = asDay(row.day);
      const name = String(row.name ?? '').trim();
      if (day && name) {
        namesByDay[day] = name;
      }
    }

    const typesByDay: Record<string, string> = {};
    for (const row of (types.values ?? []) as TypeRow[]) {
      const day = asDay(row.day);
      const label = String(row.label ?? '').trim();
      if (day && label) {
        typesByDay[day] = label;
      }
    }

    const stepsByDate: Record<string, number> = {};
    for (const row of (steps.values ?? []) as StepDayRow[]) {
      stepsByDate[row.date] = Number(row.steps);
    }

    const logsByDay: Record<string, Record<string, SetEntry[]>> = {};
    for (const row of (logs.values ?? []) as SetRow[]) {
      const day = asDay(row.day);
      if (!day) {
        continue;
      }
      ((logsByDay[day] ??= {})[row.exercise_id] ??= []).push({
        reps: clampReps(Number(row.reps)),
        kg: clampKg(Number(row.kg)),
        done: !!row.done,
      });
    }

    const valuesByExercise: Record<string, ExerciseValues> = {};
    for (const row of (lastValues.values ?? []) as LastValueRow[]) {
      valuesByExercise[row.exercise_id] = {
        reps: clampReps(Number(row.reps)),
        kg: clampKg(Number(row.kg)),
      };
    }

    const sessionsById = new Map<string, { row: SessionRow; exercises: Map<string, SetEntry[]> }>();
    for (const row of (sessions.values ?? []) as SessionRow[]) {
      sessionsById.set(row.id, { row, exercises: new Map() });
    }
    for (const row of (sessionSets.values ?? []) as SessionSetRow[]) {
      const session = sessionsById.get(row.session_id);
      if (!session) {
        continue;
      }
      const entries = session.exercises.get(row.exercise_id) ?? [];
      entries.push({
        reps: clampReps(Number(row.reps)),
        kg: clampKg(Number(row.kg)),
        done: !!row.done,
      });
      session.exercises.set(row.exercise_id, entries);
    }

    const workoutSessions: WorkoutSession[] = [];
    for (const { row, exercises } of sessionsById.values()) {
      const day = asDay(row.day);
      if (!day) {
        continue;
      }
      workoutSessions.push({
        id: row.id,
        date: row.date,
        day,
        demo: !!row.demo,
        exercises: [...exercises.entries()].map(([exerciseId, sets]) => ({ exerciseId, sets })),
      });
    }

    const metaValues: Record<string, string> = {};
    for (const row of (meta.values ?? []) as MetaRow[]) {
      metaValues[row.key] = row.value;
    }
    // Synchronized settings live in user_preference and take precedence over legacy app_meta.
    for (const row of (preferences.values ?? []) as MetaRow[]) {
      metaValues[row.key] = row.value;
    }

    // A clock that is behind previously pulled revisions must still produce newer edits.
    for (const table of SYNC_TABLES) {
      const maxRows = await queryRows(db, `SELECT MAX(updated_at) AS max_updated FROM ${table}`);
      this.raiseTimestampFloor(maxRows[0]?.['max_updated']);
    }

    return {
      days: sortDays(
        ((days.values ?? []) as DayRow[])
          .map((row) => asDay(row.day))
          .filter((day): day is DayKey => !!day),
      ),
      routines: routineMap as RoutineMap,
      names: namesByDay,
      types: typesByDay,
      logs: logsByDay as SessionLogs,
      lastValues: valuesByExercise,
      sessions: workoutSessions,
      steps: stepsByDate,
      meta: metaValues,
    };
  }

  savePlan(days: readonly DayKey[], routines: RoutineMap): Promise<void> {
    return this.queue(async (db) => {
      const timestamp = this.nextTimestamp();
      const statements: Statement[] = [];

      const currentDays = await queryRows(
        db,
        'SELECT day, position, deleted_at FROM plan_day',
      );
      const currentDayByKey = new Map(currentDays.map((row) => [String(row['day']), row]));
      const desiredDays = days.map((day, index) => ({ day, position: index }));
      const desiredDayKeys = new Set(desiredDays.map((desired) => desired.day));

      for (const desired of desiredDays) {
        const current = currentDayByKey.get(desired.day);
        const same =
          current !== undefined &&
          current['deleted_at'] === null &&
          Number(current['position']) === desired.position;
        if (!same) {
          statements.push(
            upsertRow('plan_day', ['day', 'position'], ['day'], [desired.day, desired.position], timestamp),
          );
        }
      }
      for (const [day, current] of currentDayByKey) {
        if (!desiredDayKeys.has(day as DayKey) && current['deleted_at'] === null) {
          statements.push(tombstoneRow('plan_day', [day], timestamp));
        }
      }

      statements.push(...(await this.routineItemStatements(db, null, routines, timestamp)));
      await this.runStatements(db, statements, true);
    });
  }

  saveRoutineName(day: DayKey, name: string): Promise<void> {
    const clean = name.trim();
    const timestamp = this.nextTimestamp();
    if (!clean) {
      return this.mutate([
        tombstoneWhere('routine_name', 'day = ?', [day], timestamp),
      ], true);
    }
    return this.mutate([
      upsertRow('routine_name', ['day', 'name'], ['day'], [day, clean], timestamp, true),
    ], true);
  }

  saveRoutineType(day: DayKey, label: string): Promise<void> {
    const clean = label.trim();
    const timestamp = this.nextTimestamp();
    if (!clean) {
      return this.mutate([
        tombstoneWhere('routine_type', 'day = ?', [day], timestamp),
      ], true);
    }
    return this.mutate([
      upsertRow('routine_type', ['day', 'label'], ['day'], [day, clean], timestamp, true),
    ], true);
  }

  saveRoutine(day: DayKey, routine: readonly PlannedExercise[]): Promise<void> {
    return this.queue(async (db) => {
      const timestamp = this.nextTimestamp();
      const statements = await this.routineItemStatements(db, day, { [day]: routine }, timestamp);
      await this.runStatements(db, statements, true);
    });
  }

  saveSets(day: DayKey, exerciseId: string, entries: readonly SetEntry[]): Promise<void> {
    const timestamp = this.nextTimestamp();
    const statements: Statement[] = entries.map((entry, index) =>
      upsertRow(
        'set_log',
        ['day', 'exercise_id', 'position', 'reps', 'kg', 'done'],
        ['day', 'exercise_id', 'position'],
        [day, exerciseId, index, entry.reps, entry.kg, entry.done ? 1 : 0],
        timestamp,
        true,
      ),
    );
    statements.push(
      tombstoneWhere(
        'set_log',
        'day = ? AND exercise_id = ? AND position >= ?',
        [day, exerciseId, entries.length],
        timestamp,
      ),
    );
    return this.mutate(statements, true);
  }

  deleteDayLogs(day: DayKey): Promise<void> {
    return this.mutate([
      tombstoneWhere('set_log', 'day = ?', [day], this.nextTimestamp()),
    ], true);
  }

  saveLastValue(exerciseId: string, values: ExerciseValues): Promise<void> {
    return this.mutate([
      upsertRow(
        'last_value',
        ['exercise_id', 'reps', 'kg'],
        ['exercise_id'],
        [exerciseId, values.reps, values.kg],
        this.nextTimestamp(),
        true,
      ),
    ], true);
  }

  replaceSessions(sessions: readonly WorkoutSession[]): Promise<void> {
    return this.queue(async (db) => {
      const timestamp = this.nextTimestamp();
      const statements: Statement[] = [];

      const currentSessions = await queryRows(
        db,
        'SELECT id, date, day, demo, deleted_at FROM workout_session',
      );
      const currentSessionByKey = new Map(currentSessions.map((row) => [String(row['id']), row]));
      const desiredSessionIds = new Set(sessions.map((session) => session.id));

      for (const session of sessions) {
        const demo = session.demo ? 1 : 0;
        const current = currentSessionByKey.get(session.id);
        const same =
          current !== undefined &&
          current['deleted_at'] === null &&
          current['date'] === session.date &&
          current['day'] === session.day &&
          Number(current['demo']) === demo;
        if (!same) {
          statements.push(
            upsertRow(
              'workout_session',
              ['id', 'date', 'day', 'demo'],
              ['id'],
              [session.id, session.date, session.day, demo],
              timestamp,
            ),
          );
        }
      }
      for (const [id, current] of currentSessionByKey) {
        if (!desiredSessionIds.has(id) && current['deleted_at'] === null) {
          statements.push(tombstoneRow('workout_session', [id], timestamp));
        }
      }

      const currentSets = await queryRows(
        db,
        'SELECT session_id, exercise_id, position, reps, kg, done, deleted_at FROM session_set',
      );
      const setKeyColumns = ['session_id', 'exercise_id', 'position'];
      const currentSetByKey = new Map(
        currentSets.map((row) => [keyOf(row, setKeyColumns), row]),
      );
      const desiredSetKeys = new Set<string>();

      for (const session of sessions) {
        for (const exercise of session.exercises) {
          exercise.sets.forEach((set, index) => {
            const identity = {
              session_id: session.id,
              exercise_id: exercise.exerciseId,
              position: index,
            };
            const key = keyOf(identity, setKeyColumns);
            desiredSetKeys.add(key);
            const current = currentSetByKey.get(key);
            const same =
              current !== undefined &&
              current['deleted_at'] === null &&
              Number(current['reps']) === set.reps &&
              Number(current['kg']) === set.kg &&
              Number(current['done']) === (set.done ? 1 : 0);
            if (!same) {
              statements.push(
                upsertRow(
                  'session_set',
                  ['session_id', 'exercise_id', 'position', 'reps', 'kg', 'done'],
                  setKeyColumns,
                  [session.id, exercise.exerciseId, index, set.reps, set.kg, set.done ? 1 : 0],
                  timestamp,
                ),
              );
            }
          });
        }
      }
      for (const [key, current] of currentSetByKey) {
        if (!desiredSetKeys.has(key) && current['deleted_at'] === null) {
          statements.push(
            tombstoneRow(
              'session_set',
              [current['session_id'], current['exercise_id'], current['position']],
              timestamp,
            ),
          );
        }
      }

      await this.runStatements(db, statements, true);
    });
  }

  saveSteps(date: string, steps: number): Promise<void> {
    return this.mutate([
      upsertRow(
        'step_day',
        ['date', 'steps'],
        ['date'],
        [date, Math.max(0, Math.round(steps))],
        this.nextTimestamp(),
        true,
      ),
    ], true);
  }

  clearPlan(): Promise<void> {
    const timestamp = this.nextTimestamp();
    return this.mutate([
      tombstoneWhere('plan_day', '1 = 1', [], timestamp),
      tombstoneWhere('routine_item', '1 = 1', [], timestamp),
      tombstoneWhere('routine_name', '1 = 1', [], timestamp),
      tombstoneWhere('routine_type', '1 = 1', [], timestamp),
    ], true);
  }

  setMeta(key: string, value: string): Promise<void> {
    if (SYNCED_META_KEYS.includes(key)) {
      return this.mutate(
        [
          upsertRow(
            'user_preference',
            ['key', 'value'],
            ['key'],
            [key, value],
            this.nextTimestamp(),
            true,
          ),
        ],
        true,
      );
    }
    return this.mutate([
      {
        sql: `INSERT INTO app_meta (key, value) VALUES (?, ?)
              ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        values: [key, value],
      },
    ]);
  }

  async getPendingChanges(): Promise<readonly PendingChange[]> {
    await this.writeQueue;
    const db = await this.sqlite.getConnection();
    const changes: PendingChange[] = [];
    for (const table of SYNC_TABLES) {
      // Demo data never leaves the device: demo sessions and the sets that belong to them.
      let where = "sync_state = 'pending'";
      if (table === 'workout_session') {
        where += ' AND demo = 0';
      } else if (table === 'session_set') {
        where += ' AND session_id NOT IN (SELECT id FROM workout_session WHERE demo = 1)';
      }
      const rows = await queryRows(db, `SELECT * FROM ${table} WHERE ${where}`);
      for (const row of rows) {
        changes.push({ table, row });
      }
    }
    return changes;
  }

  markSynced(changes: readonly PendingChange[]): Promise<void> {
    const statements: Statement[] = changes.map((change) => {
      const keys = SYNC_KEYS[change.table];
      return {
        sql: `UPDATE ${change.table} SET sync_state = 'synced'
              WHERE ${keys.map((key) => `${key} = ?`).join(' AND ')}
                AND updated_at = ? AND sync_state = 'pending'`,
        values: [...keys.map((key) => change.row[key]), change.row['updated_at']],
      };
    });
    return this.mutate(statements);
  }

  /**
   * Applies downloaded rows. The newer `updated_at` wins; on a tie the server revision wins so
   * every device converges to the same value. Rows are stored as `synced` to avoid a push loop.
   */
  applyRemoteChanges(changes: readonly RemoteChange[]): Promise<number> {
    return this.queue(async (db) => {
      const statements: Statement[] = [];
      for (const change of changes) {
        this.raiseTimestampFloor(change.row['updated_at']);
        const columns = SYNC_COLUMNS[change.table];
        const keys = SYNC_KEYS[change.table];
        const keyValues = keys.map((key) => change.row[key]);
        const localRows = await queryRows(
          db,
          `SELECT updated_at FROM ${change.table} WHERE ${keys.map((key) => `${key} = ?`).join(' AND ')}`,
          keyValues,
        );
        const remoteUpdated = String(change.row['updated_at']);
        const local = localRows[0];
        if (local && compareTimestamps(remoteUpdated, String(local['updated_at'] ?? '')) < 0) {
          continue;
        }
        const insertColumns = [...columns, 'updated_at', 'deleted_at', 'sync_state'].join(', ');
        const placeholders = [...columns.map(() => '?'), '?', '?', "'synced'"].join(', ');
        const updates = [
          ...columns
            .filter((column) => !keys.includes(column))
            .map((column) => `${column} = excluded.${column}`),
          'updated_at = excluded.updated_at',
          'deleted_at = excluded.deleted_at',
          "sync_state = 'synced'",
        ].join(', ');
        statements.push({
          sql: `INSERT INTO ${change.table} (${insertColumns}) VALUES (${placeholders})
                ON CONFLICT(${keys.join(', ')}) DO UPDATE SET ${updates}`,
          values: [
            ...columns.map((column) => change.row[column] ?? null),
            remoteUpdated,
            change.row['deleted_at'] ?? null,
          ],
        });
      }
      if (statements.length === 0) {
        return 0;
      }
      for (const statement of statements) {
        await db.run(statement.sql, statement.values ? [...statement.values] : []);
      }
      await this.sqlite.persist();
      return statements.length;
    });
  }

  resetLocalData(): Promise<void> {
    return this.queue(async (db) => {
      const tables = ['app_meta', ...SYNC_TABLES];
      for (const table of tables) {
        await db.run(`DELETE FROM ${table}`, []);
      }
      this.lastTimestamp = 0;
      await this.sqlite.persist();
    });
  }

  onLocalChange(listener: () => void): () => void {
    this.localChangeListeners.add(listener);
    return () => this.localChangeListeners.delete(listener);
  }

  private async routineItemStatements(
    db: SQLiteDBConnection,
    onlyDay: DayKey | null,
    routines: RoutineMap,
    timestamp: string,
  ): Promise<Statement[]> {
    const statements: Statement[] = [];
    const currentItems = onlyDay
      ? await queryRows(
          db,
          'SELECT day, exercise_id, series, position, deleted_at FROM routine_item WHERE day = ?',
          [onlyDay],
        )
      : await queryRows(
          db,
          'SELECT day, exercise_id, series, position, deleted_at FROM routine_item',
        );
    const keyColumns = ['day', 'exercise_id'];
    const currentByKey = new Map(currentItems.map((row) => [keyOf(row, keyColumns), row]));
    const desiredKeys = new Set<string>();

    for (const [day, routine] of Object.entries(routines)) {
      ((routine ?? []) as readonly PlannedExercise[]).forEach((item, index) => {
        const identity = { day, exercise_id: item.exerciseId };
        const key = keyOf(identity, keyColumns);
        desiredKeys.add(key);
        const current = currentByKey.get(key);
        const same =
          current !== undefined &&
          current['deleted_at'] === null &&
          Number(current['series']) === item.series &&
          Number(current['position']) === index;
        if (!same) {
          statements.push(
            upsertRow(
              'routine_item',
              ['day', 'exercise_id', 'series', 'position'],
              keyColumns,
              [day, item.exerciseId, item.series, index],
              timestamp,
            ),
          );
        }
      });
    }

    for (const [key, current] of currentByKey) {
      if (!desiredKeys.has(key) && current['deleted_at'] === null) {
        statements.push(
          tombstoneRow('routine_item', [current['day'], current['exercise_id']], timestamp),
        );
      }
    }

    return statements;
  }

  /**
   * Strictly increasing ISO UTC timestamp (millisecond precision). Two writes inside the same
   * millisecond would otherwise share `updated_at`, letting a stale markSynced or LWW overwrite
   * a newer local edit.
   */
  private raiseTimestampFloor(value: unknown): void {
    if (typeof value !== 'string' || value === '') {
      return;
    }
    const ms = Date.parse(value);
    if (!Number.isNaN(ms) && ms > this.lastTimestamp) {
      this.lastTimestamp = ms;
    }
  }

  private nextTimestamp(): string {
    const now = Date.now();
    const ms = now > this.lastTimestamp ? now : this.lastTimestamp + 1;
    this.lastTimestamp = ms;
    return new Date(ms).toISOString();
  }

  /** Serializes writes so only one is ever in flight on the shared SQLite connection. */
  private queue<T>(work: (db: SQLiteDBConnection) => Promise<T>): Promise<T> {
    const run = this.writeQueue.then(async () => work(await this.sqlite.getConnection()));
    this.writeQueue = run.catch(() => undefined);
    return run;
  }

  private mutate(statements: readonly Statement[], notify = false): Promise<void> {
    return this.queue(async (db) => {
      await this.runStatements(db, statements, notify);
    });
  }

  /** Runs the statements and flushes the web store once, so a reload sees the data. */
  private async runStatements(
    db: SQLiteDBConnection,
    statements: readonly Statement[],
    notify = false,
  ): Promise<void> {
    if (statements.length === 0) {
      return;
    }
    for (const statement of statements) {
      await db.run(statement.sql, statement.values ? [...statement.values] : []);
    }
    await this.sqlite.persist();
    if (notify) {
      for (const listener of this.localChangeListeners) {
        listener();
      }
    }
  }
}
