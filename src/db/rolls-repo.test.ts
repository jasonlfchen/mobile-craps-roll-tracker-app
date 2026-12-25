import type { SQLiteDatabase } from 'expo-sqlite';

import { createTestDatabase } from './__fixtures__/test-db';
import { migrateDatabase } from './migrations';
import { appendRoll, appendRolls, deleteRoll, listRolls } from './rolls-repo';
import { createSession } from './sessions-repo';

const DICE = { leftDie: { top: 1, front: 2 }, rightDie: { top: 3, front: 4 } } as const;

/** A session whose rolls are 1+1, 2+2, … so each roll can be told apart by its faces. */
async function sessionWithRolls(db: SQLiteDatabase, name: string, count: number): Promise<number> {
  const id = await createSession(db, { name, notes: '', diceSet: DICE });
  await appendRolls(
    db,
    id,
    Array.from({ length: count }, (_, i) => ({ leftDie: ((i % 6) + 1) as 1, rightDie: ((i % 6) + 1) as 1 })),
  );
  return id;
}

/** Each roll as "seq:left-right". */
async function rollsOf(db: SQLiteDatabase, sessionId: number): Promise<string[]> {
  return (await listRolls(db, sessionId)).map((r) => `${r.seq}:${r.leftDie}-${r.rightDie}`);
}

async function idOfSeq(db: SQLiteDatabase, sessionId: number, seq: number): Promise<number> {
  const roll = (await listRolls(db, sessionId)).find((r) => r.seq === seq);
  if (!roll) throw new Error(`no roll ${seq}`);
  return roll.id;
}

describe('deleteRoll', () => {
  let db: SQLiteDatabase;

  beforeEach(async () => {
    db = await createTestDatabase();
  });

  test('deleting a middle roll renumbers the later rolls with no gap', async () => {
    const id = await sessionWithRolls(db, 'Friday', 4);
    await deleteRoll(db, id, await idOfSeq(db, id, 2));
    expect(await rollsOf(db, id)).toEqual(['1:1-1', '2:3-3', '3:4-4']);
  });

  test('deleting the first roll renumbers every other roll', async () => {
    const id = await sessionWithRolls(db, 'Friday', 3);
    await deleteRoll(db, id, await idOfSeq(db, id, 1));
    expect(await rollsOf(db, id)).toEqual(['1:2-2', '2:3-3']);
  });

  test('the next roll after a delete is numbered one past the count', async () => {
    const id = await sessionWithRolls(db, 'Friday', 3);
    await deleteRoll(db, id, await idOfSeq(db, id, 2));
    await appendRoll(db, id, { leftDie: 6, rightDie: 5 });
    expect(await rollsOf(db, id)).toEqual(['1:1-1', '2:3-3', '3:6-5']);
  });

  test('deleting the last roll changes no other roll', async () => {
    const id = await sessionWithRolls(db, 'Friday', 3);
    await deleteRoll(db, id, await idOfSeq(db, id, 3));
    expect(await rollsOf(db, id)).toEqual(['1:1-1', '2:2-2']);
  });

  test("another session's rolls keep their numbers", async () => {
    const friday = await sessionWithRolls(db, 'Friday', 3);
    const saturday = await sessionWithRolls(db, 'Saturday', 3);
    await deleteRoll(db, friday, await idOfSeq(db, friday, 1));
    expect(await rollsOf(db, saturday)).toEqual(['1:1-1', '2:2-2', '3:3-3']);
  });

  test('a roll id from another session deletes nothing', async () => {
    const friday = await sessionWithRolls(db, 'Friday', 2);
    const saturday = await sessionWithRolls(db, 'Saturday', 2);
    await deleteRoll(db, friday, await idOfSeq(db, saturday, 1));
    expect(await rollsOf(db, friday)).toEqual(['1:1-1', '2:2-2']);
    expect(await rollsOf(db, saturday)).toEqual(['1:1-1', '2:2-2']);
  });
});

describe('migration to version 4', () => {
  test('renumbers rolls left with gaps by earlier deletes, per session and in order', async () => {
    const db = await createTestDatabase();
    const friday = await sessionWithRolls(db, 'Friday', 5);
    const saturday = await sessionWithRolls(db, 'Saturday', 3);
    // The old delete removed a roll and left a gap.
    await db.runAsync('DELETE FROM rolls WHERE session_id = ? AND seq IN (2, 4)', [friday]);
    await db.runAsync('DELETE FROM rolls WHERE session_id = ? AND seq = 1', [saturday]);
    await db.execAsync('PRAGMA user_version = 3;');

    await migrateDatabase(db);

    expect(await rollsOf(db, friday)).toEqual(['1:1-1', '2:3-3', '3:5-5']);
    expect(await rollsOf(db, saturday)).toEqual(['1:2-2', '2:3-3']);
    const version = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    expect(version?.user_version).toBe(4);
  });
});
