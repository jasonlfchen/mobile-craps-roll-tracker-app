import type { SQLiteDatabase } from 'expo-sqlite';

import type { Face } from '@/domain/dice';
import type { DieOrientation, DiceSet } from '@/domain/dice-set';
import { type BettingSetup, parseBettingSetup } from '@/domain/bets/setup';

export type SessionInput = {
  name: string;
  notes: string;
  diceSet: DiceSet;
};

export type SessionRecord = SessionInput & {
  id: number;
  createdAt: number;
  updatedAt: number;
  /** The Betting tab's table minimum, bankroll and strategy for this session. */
  betting: BettingSetup;
};

export type SessionSummary = {
  id: number;
  name: string;
  createdAt: number;
  updatedAt: number;
  rollCount: number;
};

type SessionRow = {
  id: number;
  name: string;
  notes: string;
  left_top: Face;
  left_front: Face;
  right_top: Face;
  right_front: Face;
  created_at: number;
  updated_at: number;
  table_minimum: number;
  bankroll: number;
  strategy_id: string;
};

type SummaryRow = {
  id: number;
  name: string;
  created_at: number;
  updated_at: number;
  roll_count: number;
};

export async function listSessions(db: SQLiteDatabase): Promise<SessionSummary[]> {
  const rows = await db.getAllAsync<SummaryRow>(
    `SELECT s.id, s.name, s.created_at, s.updated_at, COUNT(r.id) AS roll_count
       FROM sessions s
       LEFT JOIN rolls r ON r.session_id = s.id
      GROUP BY s.id
      ORDER BY s.updated_at DESC, s.id DESC`,
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    rollCount: row.roll_count,
  }));
}

export async function getSession(db: SQLiteDatabase, id: number): Promise<SessionRecord | null> {
  const row = await db.getFirstAsync<SessionRow>('SELECT * FROM sessions WHERE id = ?', [id]);
  return row ? toRecord(row) : null;
}

export async function createSession(db: SQLiteDatabase, input: SessionInput): Promise<number> {
  const now = Date.now();
  const result = await db.runAsync(
    `INSERT INTO sessions (name, notes, left_top, left_front, right_top, right_front, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.name.trim(),
      input.notes.trim(),
      input.diceSet.leftDie.top,
      input.diceSet.leftDie.front,
      input.diceSet.rightDie.top,
      input.diceSet.rightDie.front,
      now,
      now,
    ],
  );
  return result.lastInsertRowId;
}

export async function updateSession(db: SQLiteDatabase, id: number, input: SessionInput): Promise<void> {
  await db.runAsync(
    `UPDATE sessions
        SET name = ?, notes = ?, left_top = ?, left_front = ?, right_top = ?, right_front = ?, updated_at = ?
      WHERE id = ?`,
    [
      input.name.trim(),
      input.notes.trim(),
      input.diceSet.leftDie.top,
      input.diceSet.leftDie.front,
      input.diceSet.rightDie.top,
      input.diceSet.rightDie.front,
      Date.now(),
      id,
    ],
  );
}

/** Rolls are removed by the ON DELETE CASCADE foreign key. */
export async function deleteSession(db: SQLiteDatabase, id: number): Promise<void> {
  await db.runAsync('DELETE FROM sessions WHERE id = ?', [id]);
}

/**
 * Saves the Betting tab's setup for one session. Does not bump updated_at, so changing a setting
 * does not reorder the session list. Throws on an invalid setup rather than storing it.
 */
export async function updateBettingSetup(db: SQLiteDatabase, id: number, setup: BettingSetup): Promise<void> {
  const parsed = parseBettingSetup(setup);
  if (!parsed.ok) throw new Error(`Invalid betting setup: ${Object.values(parsed.errors).join('; ')}`);
  await db.runAsync('UPDATE sessions SET table_minimum = ?, bankroll = ?, strategy_id = ? WHERE id = ?', [
    setup.tableMinimum,
    setup.bankroll,
    setup.strategyId,
    id,
  ]);
}

/** Bumps updated_at so the most recently used session sorts first. */
export async function touchSession(db: SQLiteDatabase, id: number): Promise<void> {
  await db.runAsync('UPDATE sessions SET updated_at = ? WHERE id = ?', [Date.now(), id]);
}

function toRecord(row: SessionRow): SessionRecord {
  const orientation = (top: Face, front: Face): DieOrientation => ({ top, front });
  return {
    id: row.id,
    name: row.name,
    notes: row.notes,
    diceSet: {
      leftDie: orientation(row.left_top, row.left_front),
      rightDie: orientation(row.right_top, row.right_front),
    },
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    betting: {
      tableMinimum: row.table_minimum,
      bankroll: row.bankroll,
      strategyId: row.strategy_id,
    },
  };
}
