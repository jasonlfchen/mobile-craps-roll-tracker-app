import type { SQLiteDatabase } from 'expo-sqlite';

export const DATABASE_NAME = 'craps-roll-tracker.db';

const LATEST_VERSION = 2;

/**
 * Runs on the provider's connection before any screen renders.
 * Versioned with PRAGMA user_version; add a new `if (version < n)` block for each schema change.
 */
export async function migrateDatabase(db: SQLiteDatabase): Promise<void> {
  // Foreign keys are per-connection in SQLite, so enable them on the connection the app uses.
  await db.execAsync('PRAGMA foreign_keys = ON;');

  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const version = row?.user_version ?? 0;
  if (version >= LATEST_VERSION) return;

  if (version < 1) {
    await db.execAsync(`
      PRAGMA journal_mode = 'wal';

      CREATE TABLE IF NOT EXISTS sessions (
        id          INTEGER PRIMARY KEY NOT NULL,
        name        TEXT    NOT NULL,
        notes       TEXT    NOT NULL DEFAULT '',
        left_top    INTEGER NOT NULL CHECK (left_top BETWEEN 1 AND 6),
        left_front  INTEGER NOT NULL CHECK (left_front BETWEEN 1 AND 6),
        right_top   INTEGER NOT NULL CHECK (right_top BETWEEN 1 AND 6),
        right_front INTEGER NOT NULL CHECK (right_front BETWEEN 1 AND 6),
        created_at  INTEGER NOT NULL,
        updated_at  INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS rolls (
        id          INTEGER PRIMARY KEY NOT NULL,
        session_id  INTEGER NOT NULL REFERENCES sessions (id) ON DELETE CASCADE,
        seq         INTEGER NOT NULL,
        left_face   INTEGER NOT NULL CHECK (left_face BETWEEN 1 AND 6),
        right_face  INTEGER NOT NULL CHECK (right_face BETWEEN 1 AND 6),
        created_at  INTEGER NOT NULL,
        UNIQUE (session_id, seq)
      );
    `);
  }

  // Version 2: the Betting tab's setup, kept per session. Existing sessions get the defaults.
  // The defaults here match DEFAULT_BETTING_SETUP in src/domain/bets/setup.ts (a test checks it).
  if (version < 2) {
    await db.execAsync(`
      ALTER TABLE sessions ADD COLUMN table_minimum INTEGER NOT NULL DEFAULT 15
        CHECK (table_minimum BETWEEN 1 AND 1000);
      ALTER TABLE sessions ADD COLUMN bankroll INTEGER NOT NULL DEFAULT 500
        CHECK (bankroll BETWEEN 1 AND 1000000);
      ALTER TABLE sessions ADD COLUMN strategy_id TEXT NOT NULL DEFAULT 'pass-max-odds';
    `);
  }

  await db.execAsync(`PRAGMA user_version = ${LATEST_VERSION};`);
}
