import type { SQLiteDatabase } from 'expo-sqlite';

import { BONETRACKER_SAMPLE_SESSIONS } from '@/domain/__fixtures__/bonetracker-sessions';

import { appendRolls } from './rolls-repo';
import { createSession, deleteSession, listSessions } from './sessions-repo';

export type SeedResult = {
  /** Names of the sessions this call created. */
  added: string[];
  /** Names of the sessions already in the list, which are left alone. */
  skipped: string[];
};

/**
 * Dev only: loads the four BoneTracker sample sessions. A sample whose name is already in the
 * list is skipped, so pressing the button twice does not duplicate them. A session whose rolls
 * fail to save is removed again, so a retry is never left with an empty session.
 */
export async function seedSampleSessions(db: SQLiteDatabase): Promise<SeedResult> {
  const existing = new Set((await listSessions(db)).map((session) => session.name));
  const result: SeedResult = { added: [], skipped: [] };

  for (const sample of BONETRACKER_SAMPLE_SESSIONS) {
    if (existing.has(sample.name)) {
      result.skipped.push(sample.name);
      continue;
    }
    const id = await createSession(db, {
      name: sample.name,
      notes: 'Sample data from the BoneTracker workbook.',
      diceSet: sample.diceSet,
    });
    try {
      await appendRolls(
        db,
        id,
        sample.rolls.map(([leftDie, rightDie]) => ({ leftDie, rightDie })),
      );
    } catch (error) {
      await deleteSession(db, id);
      throw error;
    }
    result.added.push(sample.name);
  }

  return result;
}
