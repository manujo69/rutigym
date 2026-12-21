export const DATABASE_VERSION = 3;

/** Tables whose rows are synchronized with the cloud. app_meta stays device-local. */
export const SYNC_TABLES = [
  'plan_day',
  'step_day',
  'routine_name',
  'routine_type',
  'routine_item',
  'set_log',
  'last_value',
  'workout_session',
  'session_set',
  'user_preference',
] as const;

export type SyncTable = (typeof SYNC_TABLES)[number];

/** Natural primary key of each syncable table; identity for row-level last-write-wins. */
export const SYNC_KEYS: Readonly<Record<SyncTable, readonly string[]>> = {
  plan_day: ['day'],
  step_day: ['date'],
  routine_name: ['day'],
  routine_type: ['day'],
  routine_item: ['day', 'exercise_id'],
  set_log: ['day', 'exercise_id', 'position'],
  last_value: ['exercise_id'],
  workout_session: ['id'],
  session_set: ['session_id', 'exercise_id', 'position'],
  user_preference: ['key'],
};

/** Tables present since schema v1 (every syncable table except the later user_preference). */
export const LEGACY_SYNC_TABLES = SYNC_TABLES.filter((table) => table !== 'user_preference');

/**
 * app_meta key with the v1 backup. The value is the JSON document encoded as hex: the Android
 * plugin splits migration SQL on `;\n` and cuts every line at `--`, so embedding raw JSON
 * (which may contain user text) inside the migration script would break on those devices.
 */
/** Data columns (without sync bookkeeping) mirrored by each remote table. */
export const SYNC_COLUMNS: Readonly<Record<SyncTable, readonly string[]>> = {
  plan_day: ['day', 'position'],
  step_day: ['date', 'steps'],
  routine_name: ['day', 'name'],
  routine_type: ['day', 'label'],
  routine_item: ['day', 'exercise_id', 'series', 'position'],
  set_log: ['day', 'exercise_id', 'position', 'reps', 'kg', 'done'],
  last_value: ['exercise_id', 'reps', 'kg'],
  workout_session: ['id', 'date', 'day', 'demo'],
  session_set: ['session_id', 'exercise_id', 'position', 'reps', 'kg', 'done'],
  user_preference: ['key', 'value'],
};

/** app_meta keys that are synchronized through the user_preference table. */
export const SYNCED_META_KEYS: readonly string[] = ['theme', 'language', 'image_model'];

export const LAST_SYNC_META_KEY = 'last_sync_at';
export const SYNC_CURSOR_PREFIX = 'last_sync_';

export const BACKUP_META_KEY = 'schema_v1_backup';

/** Schema v1, kept verbatim to build legacy fixtures in the migration specs. */
export const SCHEMA_V1 = `
CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS plan_day (
  day TEXT PRIMARY KEY,
  position INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS step_day (
  date TEXT PRIMARY KEY,
  steps INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS routine_name (
  day TEXT PRIMARY KEY,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS routine_type (
  day TEXT PRIMARY KEY,
  label TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS routine_item (
  day TEXT NOT NULL,
  exercise_id TEXT NOT NULL,
  series INTEGER NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (day, exercise_id)
);

CREATE TABLE IF NOT EXISTS set_log (
  day TEXT NOT NULL,
  exercise_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  reps INTEGER NOT NULL,
  kg REAL NOT NULL,
  done INTEGER NOT NULL,
  PRIMARY KEY (day, exercise_id, position)
);

CREATE TABLE IF NOT EXISTS last_value (
  exercise_id TEXT PRIMARY KEY,
  reps INTEGER NOT NULL,
  kg REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS workout_session (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  day TEXT NOT NULL,
  demo INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS session_set (
  session_id TEXT NOT NULL,
  exercise_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  reps INTEGER NOT NULL,
  kg REAL NOT NULL,
  done INTEGER NOT NULL,
  PRIMARY KEY (session_id, exercise_id, position)
);

CREATE INDEX IF NOT EXISTS idx_session_set_session ON session_set (session_id);
CREATE INDEX IF NOT EXISTS idx_routine_item_day ON routine_item (day);
CREATE INDEX IF NOT EXISTS idx_set_log_day ON set_log (day);
`;

/**
 * Schema v2: every syncable table carries the sync bookkeeping. `updated_at` is ISO UTC with
 * milliseconds, `deleted_at` is the tombstone, `sync_state` is `pending` or `synced`.
 */
export const SCHEMA_V2 = `
CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS plan_day (
  day TEXT PRIMARY KEY,
  position INTEGER NOT NULL,
  updated_at TEXT NOT NULL DEFAULT '',
  deleted_at TEXT,
  sync_state TEXT NOT NULL DEFAULT 'pending'
);

CREATE TABLE IF NOT EXISTS step_day (
  date TEXT PRIMARY KEY,
  steps INTEGER NOT NULL,
  updated_at TEXT NOT NULL DEFAULT '',
  deleted_at TEXT,
  sync_state TEXT NOT NULL DEFAULT 'pending'
);

CREATE TABLE IF NOT EXISTS routine_name (
  day TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT '',
  deleted_at TEXT,
  sync_state TEXT NOT NULL DEFAULT 'pending'
);

CREATE TABLE IF NOT EXISTS routine_type (
  day TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT '',
  deleted_at TEXT,
  sync_state TEXT NOT NULL DEFAULT 'pending'
);

CREATE TABLE IF NOT EXISTS routine_item (
  day TEXT NOT NULL,
  exercise_id TEXT NOT NULL,
  series INTEGER NOT NULL,
  position INTEGER NOT NULL,
  updated_at TEXT NOT NULL DEFAULT '',
  deleted_at TEXT,
  sync_state TEXT NOT NULL DEFAULT 'pending',
  PRIMARY KEY (day, exercise_id)
);

CREATE TABLE IF NOT EXISTS set_log (
  day TEXT NOT NULL,
  exercise_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  reps INTEGER NOT NULL,
  kg REAL NOT NULL,
  done INTEGER NOT NULL,
  updated_at TEXT NOT NULL DEFAULT '',
  deleted_at TEXT,
  sync_state TEXT NOT NULL DEFAULT 'pending',
  PRIMARY KEY (day, exercise_id, position)
);

CREATE TABLE IF NOT EXISTS last_value (
  exercise_id TEXT PRIMARY KEY,
  reps INTEGER NOT NULL,
  kg REAL NOT NULL,
  updated_at TEXT NOT NULL DEFAULT '',
  deleted_at TEXT,
  sync_state TEXT NOT NULL DEFAULT 'pending'
);

CREATE TABLE IF NOT EXISTS workout_session (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  day TEXT NOT NULL,
  demo INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT '',
  deleted_at TEXT,
  sync_state TEXT NOT NULL DEFAULT 'pending'
);

CREATE TABLE IF NOT EXISTS session_set (
  session_id TEXT NOT NULL,
  exercise_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  reps INTEGER NOT NULL,
  kg REAL NOT NULL,
  done INTEGER NOT NULL,
  updated_at TEXT NOT NULL DEFAULT '',
  deleted_at TEXT,
  sync_state TEXT NOT NULL DEFAULT 'pending',
  PRIMARY KEY (session_id, exercise_id, position)
);

CREATE INDEX IF NOT EXISTS idx_session_set_session ON session_set (session_id);
CREATE INDEX IF NOT EXISTS idx_routine_item_day ON routine_item (day);
CREATE INDEX IF NOT EXISTS idx_set_log_day ON set_log (day);
`;

export const SCHEMA_V3 = `${SCHEMA_V2}
CREATE TABLE IF NOT EXISTS user_preference (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT '',
  deleted_at TEXT,
  sync_state TEXT NOT NULL DEFAULT 'pending'
);
`;

/** Minimal connection surface used by the migration runner (SqliteService and test doubles). */
export interface MigrationConnection {
  query(statement: string): Promise<{ values?: readonly unknown[] }>;
  execute(statements: string, transaction?: boolean): Promise<unknown>;
}

/**
 * Brings a database to the current schema. An empty database is created straight on v2; an
 * existing v1 database (which reports user_version 0, as v1 never set it) is backed up and
 * migrated inside one transaction, so a failure leaves it untouched on v1.
 */
export async function migrateDatabase(db: MigrationConnection): Promise<boolean> {
  let version = await readUserVersion(db);
  if (version >= DATABASE_VERSION) {
    return false;
  }

  if (!(await hasV1Tables(db))) {
    // Empty database: create the current schema directly.
    await db.execute(`${SCHEMA_V3}\nPRAGMA user_version = ${DATABASE_VERSION};`, true);
    return true;
  }

  const timestamp = new Date().toISOString();
  if (version < 2) {
    const backup = JSON.stringify({ createdAt: timestamp, tables: await readV1Tables(db) });
    await db.execute(buildV1ToV2Migration(hexEncode(backup), timestamp), true);
    version = 2;
  }

  if (version < 3) {
    await db.execute(buildV2ToV3Migration(timestamp), true);
  }
  return true;
}

function hexEncode(value: string): string {
  const bytes = new TextEncoder().encode(value);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function readUserVersion(db: MigrationConnection): Promise<number> {
  const result = await db.query('PRAGMA user_version');
  const row = (result.values ?? [])[0] as Record<string, unknown> | undefined;
  return Number(row?.['user_version'] ?? 0);
}

async function hasV1Tables(db: MigrationConnection): Promise<boolean> {
  const result = await db.query(
    `SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('app_meta', 'plan_day')`,
  );
  return (result.values ?? []).length > 0;
}

async function readV1Tables(db: MigrationConnection): Promise<Record<string, unknown[]>> {
  const tables: Record<string, unknown[]> = {};
  for (const table of ['app_meta', ...LEGACY_SYNC_TABLES]) {
    const result = await db.query(`SELECT * FROM ${table}`);
    tables[table] = [...(result.values ?? [])];
  }
  return tables;
}

function sqlString(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

function buildV1ToV2Migration(backupHex: string, timestamp: string): string {
  const ts = sqlString(timestamp);
  const statements = [
    `INSERT INTO app_meta (key, value) VALUES (${sqlString(BACKUP_META_KEY)}, ${sqlString(backupHex)})
     ON CONFLICT(key) DO UPDATE SET value = excluded.value;`,
  ];

  for (const table of LEGACY_SYNC_TABLES) {
    statements.push(
      `ALTER TABLE ${table} ADD COLUMN updated_at TEXT NOT NULL DEFAULT '';`,
      `ALTER TABLE ${table} ADD COLUMN deleted_at TEXT;`,
      `ALTER TABLE ${table} ADD COLUMN sync_state TEXT NOT NULL DEFAULT 'pending';`,
      `UPDATE ${table} SET updated_at = ${ts};`,
    );
  }

  // This script always lands on schema v2; later steps advance the version separately.
  statements.push('PRAGMA user_version = 2;');
  return statements.join('\n');
}

function buildV2ToV3Migration(timestamp: string): string {
  const ts = sqlString(timestamp);
  const keys = SYNCED_META_KEYS.map(sqlString).join(', ');
  const statements = [
    `CREATE TABLE IF NOT EXISTS user_preference (
       key TEXT PRIMARY KEY,
       value TEXT NOT NULL,
       updated_at TEXT NOT NULL DEFAULT '',
       deleted_at TEXT,
       sync_state TEXT NOT NULL DEFAULT 'pending'
     );`,
    `INSERT OR IGNORE INTO user_preference (key, value, updated_at, deleted_at, sync_state)
       SELECT key, value, ${ts}, NULL, 'pending' FROM app_meta WHERE key IN (${keys});`,
    `DELETE FROM app_meta WHERE key IN (${keys});`,
    `PRAGMA user_version = 3;`,
  ];
  return statements.join('\n');
}
