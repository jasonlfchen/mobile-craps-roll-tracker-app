import type { SQLiteDatabase } from 'expo-sqlite';

import { createTestDatabase } from './__fixtures__/test-db';
import { createSession, deleteSession, getSession, listSessions } from './sessions-repo';

const DICE = {
  leftDie: { top: 1, front: 2 },
  rightDie: { top: 3, front: 4 },
} as const;

async function addSession(db: SQLiteDatabase, name: string, rollCount: number): Promise<number> {
  const id = await createSession(db, { name, notes: '', diceSet: DICE });
  for (let seq = 1; seq <= rollCount; seq++) {
    await db.runAsync('INSERT INTO rolls (session_id, seq, left_face, right_face, created_at) VALUES (?, ?, ?, ?, ?)', [
      id,
      seq,
      1,
      2,
      Date.now(),
    ]);
  }
  return id;
}

async function rollCountFor(db: SQLiteDatabase, sessionId: number): Promise<number> {
  const row = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM rolls WHERE session_id = ?', [
    sessionId,
  ]);
  return row?.n ?? 0;
}

describe('deleteSession', () => {
  let db: SQLiteDatabase;

  beforeEach(async () => {
    db = await createTestDatabase();
  });

  test('removes the session and cascades to its rolls', async () => {
    const id = await addSession(db, 'Friday', 3);

    await deleteSession(db, id);

    expect(await getSession(db, id)).toBeNull();
    expect(await rollCountFor(db, id)).toBe(0);
  });

  test('leaves other sessions and their rolls untouched', async () => {
    const doomed = await addSession(db, 'Friday', 3);
    const kept = await addSession(db, 'Saturday', 2);

    await deleteSession(db, doomed);

    expect(await getSession(db, kept)).not.toBeNull();
    expect(await rollCountFor(db, kept)).toBe(2);
  });

  test('drops the session from the list', async () => {
    const doomed = await addSession(db, 'Friday', 1);
    await addSession(db, 'Saturday', 0);

    await deleteSession(db, doomed);

    const names = (await listSessions(db)).map((s) => s.name);
    expect(names).toEqual(['Saturday']);
  });

  test('is a no-op for an id that does not exist', async () => {
    await addSession(db, 'Friday', 1);

    await expect(deleteSession(db, 999)).resolves.toBeUndefined();
    expect(await listSessions(db)).toHaveLength(1);
  });
});
