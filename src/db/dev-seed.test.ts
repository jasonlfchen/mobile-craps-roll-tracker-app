import type { SQLiteDatabase } from 'expo-sqlite';

import { BONETRACKER_SAMPLE_SESSIONS } from '@/domain/__fixtures__/bonetracker-sessions';

import { createTestDatabase } from './__fixtures__/test-db';
import { seedSampleSessions } from './dev-seed';
import { listRolls } from './rolls-repo';
import { listSessions } from './sessions-repo';

describe('seedSampleSessions', () => {
  let db: SQLiteDatabase;

  beforeEach(async () => {
    db = await createTestDatabase();
  });

  test('adds the four BoneTracker sessions with their roll counts', async () => {
    const result = await seedSampleSessions(db);

    expect(result.added).toEqual(BONETRACKER_SAMPLE_SESSIONS.map((session) => session.name));
    expect(result.skipped).toEqual([]);

    const sessions = await listSessions(db);
    expect(sessions).toHaveLength(4);
    for (const sample of BONETRACKER_SAMPLE_SESSIONS) {
      const session = sessions.find((row) => row.name === sample.name);
      expect(session?.rollCount).toBe(sample.expected.rollCount);
    }
  });

  test('stores the rolls in workbook order', async () => {
    await seedSampleSessions(db);

    const sample = BONETRACKER_SAMPLE_SESSIONS[0];
    const session = (await listSessions(db)).find((row) => row.name === sample.name);
    const rolls = await listRolls(db, session!.id);

    expect(rolls.map((roll) => roll.seq)).toEqual(sample.rolls.map((_roll, i) => i + 1));
    expect(rolls[0]).toMatchObject({ leftDie: sample.rolls[0][0], rightDie: sample.rolls[0][1] });
    const last = sample.rolls[sample.rolls.length - 1];
    expect(rolls[rolls.length - 1]).toMatchObject({ leftDie: last[0], rightDie: last[1] });
  });

  test('running it again skips every session and adds nothing', async () => {
    await seedSampleSessions(db);
    const again = await seedSampleSessions(db);

    expect(again.added).toEqual([]);
    expect(again.skipped).toHaveLength(4);
    expect(await listSessions(db)).toHaveLength(4);
  });

  test('leaves an existing session with the same name alone', async () => {
    await db.runAsync(
      `INSERT INTO sessions (name, notes, left_top, left_front, right_top, right_front, created_at, updated_at)
       VALUES (?, '', 4, 5, 4, 5, 0, 0)`,
      [BONETRACKER_SAMPLE_SESSIONS[1].name],
    );

    const result = await seedSampleSessions(db);

    expect(result.skipped).toEqual([BONETRACKER_SAMPLE_SESSIONS[1].name]);
    expect(result.added).toHaveLength(3);
    const sessions = await listSessions(db);
    expect(sessions).toHaveLength(4);
    expect(sessions.find((row) => row.name === BONETRACKER_SAMPLE_SESSIONS[1].name)?.rollCount).toBe(0);
  });
});
