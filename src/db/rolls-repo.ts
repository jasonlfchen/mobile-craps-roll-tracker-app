import type { SQLiteDatabase } from 'expo-sqlite';

import { type Face, isFace } from '@/domain/dice';
import type { Roll } from '@/domain/roll';

import { touchSession } from './sessions-repo';

export type StoredRoll = Roll & {
  id: number;
  seq: number;
};

type RollRow = {
  id: number;
  seq: number;
  left_face: Face;
  right_face: Face;
};

export async function listRolls(db: SQLiteDatabase, sessionId: number): Promise<StoredRoll[]> {
  const rows = await db.getAllAsync<RollRow>(
    'SELECT id, seq, left_face, right_face FROM rolls WHERE session_id = ? ORDER BY seq ASC',
    [sessionId],
  );
  return rows.map(toStoredRoll);
}

/** Appends a roll after the highest sequence number in the session. */
export async function appendRoll(db: SQLiteDatabase, sessionId: number, roll: Roll): Promise<number> {
  assertRoll(roll);
  let insertedId = 0;
  await db.withTransactionAsync(async () => {
    const result = await db.runAsync(
      `INSERT INTO rolls (session_id, seq, left_face, right_face, created_at)
       VALUES (?, (SELECT COALESCE(MAX(seq), 0) + 1 FROM rolls WHERE session_id = ?), ?, ?, ?)`,
      [sessionId, sessionId, roll.leftDie, roll.rightDie, Date.now()],
    );
    insertedId = result.lastInsertRowId;
    await touchSession(db, sessionId);
  });
  return insertedId;
}

/**
 * Appends many rolls in order, in one transaction, after the session's highest sequence number.
 * Used to load a whole session at once (the dev seed), where one transaction per roll would be slow.
 */
export async function appendRolls(db: SQLiteDatabase, sessionId: number, rolls: readonly Roll[]): Promise<void> {
  rolls.forEach((roll) => assertRoll(roll));
  if (rolls.length === 0) return;
  await db.withTransactionAsync(async () => {
    const latest = await db.getFirstAsync<{ max_seq: number }>(
      'SELECT COALESCE(MAX(seq), 0) AS max_seq FROM rolls WHERE session_id = ?',
      [sessionId],
    );
    let seq = latest?.max_seq ?? 0;
    const now = Date.now();
    for (const roll of rolls) {
      seq += 1;
      await db.runAsync(
        'INSERT INTO rolls (session_id, seq, left_face, right_face, created_at) VALUES (?, ?, ?, ?, ?)',
        [sessionId, seq, roll.leftDie, roll.rightDie, now],
      );
    }
    await touchSession(db, sessionId);
  });
}

export async function updateRoll(db: SQLiteDatabase, sessionId: number, rollId: number, roll: Roll): Promise<void> {
  assertRoll(roll);
  await db.withTransactionAsync(async () => {
    await db.runAsync('UPDATE rolls SET left_face = ?, right_face = ? WHERE id = ?', [
      roll.leftDie,
      roll.rightDie,
      rollId,
    ]);
    await touchSession(db, sessionId);
  });
}

export async function deleteRoll(db: SQLiteDatabase, sessionId: number, rollId: number): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM rolls WHERE id = ?', [rollId]);
    await touchSession(db, sessionId);
  });
}

/** Removes the latest roll. Returns false when the session has no rolls. */
export async function deleteLastRoll(db: SQLiteDatabase, sessionId: number): Promise<boolean> {
  let removed = false;
  await db.withTransactionAsync(async () => {
    const result = await db.runAsync(
      `DELETE FROM rolls
        WHERE id = (SELECT id FROM rolls WHERE session_id = ? ORDER BY seq DESC LIMIT 1)`,
      [sessionId],
    );
    removed = result.changes > 0;
    if (removed) await touchSession(db, sessionId);
  });
  return removed;
}

function toStoredRoll(row: RollRow): StoredRoll {
  return { id: row.id, seq: row.seq, leftDie: row.left_face, rightDie: row.right_face };
}

function assertRoll(roll: Roll): void {
  if (!isFace(roll.leftDie) || !isFace(roll.rightDie)) {
    throw new Error(`Invalid roll: ${roll.leftDie}-${roll.rightDie}`);
  }
}
