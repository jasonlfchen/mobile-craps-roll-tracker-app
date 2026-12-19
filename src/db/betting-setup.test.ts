/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';

import { DEFAULT_BETTING_SETUP } from '@/domain/bets/setup';
import { migrateDatabase } from './migrations';
import { adaptRaw, createTestDatabase } from './__fixtures__/test-db';
import { createSession, getSession, listSessions, updateBettingSetup } from './sessions-repo';

const DICE = { leftDie: { top: 1, front: 2 }, rightDie: { top: 3, front: 4 } } as const;

describe('betting setup storage', () => {
  let db: SQLiteDatabase;

  beforeEach(async () => {
    db = await createTestDatabase();
  });

  test('a new session has the default betting setup', async () => {
    const id = await createSession(db, { name: 'Friday', notes: '', diceSet: DICE });
    expect((await getSession(db, id))?.betting).toEqual(DEFAULT_BETTING_SETUP);
  });

  test('a saved setup reads back exactly', async () => {
    const id = await createSession(db, { name: 'Friday', notes: '', diceSet: DICE });
    const setup = { tableMinimum: 25, bankroll: 300, strategyId: 'field-only' };
    await updateBettingSetup(db, id, setup);
    expect((await getSession(db, id))?.betting).toEqual(setup);
  });

  test('saving a setup does not change updated_at or the session order', async () => {
    const a = await createSession(db, { name: 'A', notes: '', diceSet: DICE });
    const b = await createSession(db, { name: 'B', notes: '', diceSet: DICE });
    await db.runAsync('UPDATE sessions SET updated_at = 100 WHERE id = ?', [a]);
    await db.runAsync('UPDATE sessions SET updated_at = 200 WHERE id = ?', [b]);
    await updateBettingSetup(db, a, { tableMinimum: 25, bankroll: 300, strategyId: 'field-only' });

    const row = await getSession(db, a);
    expect(row?.updatedAt).toBe(100);
    expect((await listSessions(db)).map((s) => s.id)).toEqual([b, a]);
  });

  test('refuses an invalid setup instead of storing it', async () => {
    const id = await createSession(db, { name: 'Friday', notes: '', diceSet: DICE });
    await expect(
      updateBettingSetup(db, id, { tableMinimum: 0, bankroll: 300, strategyId: 'field-only' }),
    ).rejects.toThrow(/Invalid betting setup/);
    expect((await getSession(db, id))?.betting).toEqual(DEFAULT_BETTING_SETUP);
  });

  test('the database itself rejects a table minimum of zero or a bankroll of zero', async () => {
    const id = await createSession(db, { name: 'Friday', notes: '', diceSet: DICE });
    await expect(db.runAsync('UPDATE sessions SET table_minimum = 0 WHERE id = ?', [id])).rejects.toThrow();
    await expect(db.runAsync('UPDATE sessions SET bankroll = 0 WHERE id = ?', [id])).rejects.toThrow();
  });

  test('a version 1 database keeps its sessions and gains the defaults', async () => {
    const raw = new DatabaseSync(':memory:');
    raw.exec(`
      CREATE TABLE sessions (
        id INTEGER PRIMARY KEY NOT NULL, name TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '',
        left_top INTEGER NOT NULL, left_front INTEGER NOT NULL,
        right_top INTEGER NOT NULL, right_front INTEGER NOT NULL,
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
      );
      CREATE TABLE rolls (
        id INTEGER PRIMARY KEY NOT NULL, session_id INTEGER NOT NULL, seq INTEGER NOT NULL,
        left_face INTEGER NOT NULL, right_face INTEGER NOT NULL, created_at INTEGER NOT NULL
      );
      INSERT INTO sessions (name, left_top, left_front, right_top, right_front, created_at, updated_at)
        VALUES ('Old session', 1, 2, 3, 4, 1, 1);
      PRAGMA user_version = 1;
    `);
    const old = adaptRaw(raw);
    await migrateDatabase(old);

    const version = await old.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    expect(version?.user_version).toBe(3);
    const sessions = await listSessions(old);
    expect(sessions.map((s) => s.name)).toEqual(['Old session']);
    const [only] = sessions;
    expect((await getSession(old, only.id))?.betting).toEqual(DEFAULT_BETTING_SETUP);
  });

  test('a session saved on the removed martingale strategy moves to the power press', async () => {
    const id = await createSession(db, { name: 'Friday', notes: '', diceSet: DICE });
    await db.runAsync("UPDATE sessions SET strategy_id = 'martingale-pass' WHERE id = ?", [id]);
    await db.execAsync('PRAGMA user_version = 2;');

    await migrateDatabase(db);

    expect((await getSession(db, id))?.betting.strategyId).toBe('power-press-inside');
  });

  test('a session on a strategy that still exists is not changed by the migration', async () => {
    const id = await createSession(db, { name: 'Friday', notes: '', diceSet: DICE });
    const setup = { tableMinimum: 25, bankroll: 300, strategyId: 'field-only' };
    await updateBettingSetup(db, id, setup);
    await db.execAsync('PRAGMA user_version = 2;');

    await migrateDatabase(db);

    expect((await getSession(db, id))?.betting).toEqual(setup);
  });
});
