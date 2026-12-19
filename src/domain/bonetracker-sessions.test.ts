import { BONETRACKER_SAMPLE_SESSIONS, type SampleSession } from './__fixtures__/bonetracker-sessions';
import { computeHardWayStats, HARD_WAYS } from './hard-way-stats';
import { analyzeRoll } from './roll';
import { computeRollStats } from './stats';

describe.each(BONETRACKER_SAMPLE_SESSIONS.map((session) => [session.name, session] as const))(
  '%s against the BoneTracker sheet',
  (_name, session: SampleSession) => {
    const analyses = session.rolls.map(([leftDie, rightDie]) =>
      analyzeRoll(session.diceSet, { leftDie, rightDie }),
    );
    const totals = analyses.map((analysis) => analysis.total);
    const { expected } = session;

    test('roll count, sevens, box numbers and SRR match TossStats', () => {
      const stats = computeRollStats(totals);
      expect(stats.rollCount).toBe(expected.rollCount);
      expect(stats.sevenCount).toBe(expected.sevenCount);
      expect(stats.boxCount).toBe(expected.boxCount);
      expect(stats.srr).toBeCloseTo(expected.srr, 9);
      expect(stats.bsr).toBeCloseTo(expected.bsr, 9);
    });

    test('hard-way counts match the doubles in the rolls', () => {
      const hardWays = computeHardWayStats(analyses.map((analysis) => analysis.hardWay));
      for (const hardWay of HARD_WAYS) {
        const stat = hardWays.find((row) => row.id === hardWay.id);
        expect(stat?.tossed).toBe(expected.hardWayTossed[hardWay.total] ?? 0);
      }
    });

    test('every roll totals 2 to 12', () => {
      for (const total of totals) {
        expect(total).toBeGreaterThanOrEqual(2);
        expect(total).toBeLessThanOrEqual(12);
      }
    });
  },
);
