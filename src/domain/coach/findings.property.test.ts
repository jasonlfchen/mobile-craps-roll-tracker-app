import { forSeeds, randomFacedRolls, toRollInputs } from '@/testUtils/random-sessions';

import {
  findNotableRolls,
  MAX_SUBJECT_FINDINGS,
  MIN_EXPECTED_COUNT,
  MIN_ROLLS,
  type SubjectFinding,
  Z_THRESHOLD,
} from './findings';
import { parseCoachPayload } from './payload';
import { toPayload } from './prompt';

/** Session sizes from 36 to about 1,500 rolls, so the engine's full range runs. */
const sizeFor = (seed: number) => MIN_ROLLS + ((seed * 53) % 1464);

const COLD_SEVEN_WEIGHTS = [1, 1, 1, 1, 1, 3];

/** Fair and biased faces, cycled by seed. Biased faces make subjects (findings) appear. */
const weightsFor = (seed: number) => {
  // The last profile favours 6, which makes sevens come up less often, so cold-seven candidates appear.
  const profiles = [
    undefined,
    [1, 1, 1, 1, 1, 1.5],
    [1.6, 1, 1, 1, 1, 1],
    [1, 1, 1.4, 1, 1, 1],
    [1, 1.3, 1, 1, 1.3, 1],
    COLD_SEVEN_WEIGHTS,
  ];
  return profiles[seed % profiles.length];
};

const report = (seed: number) =>
  findNotableRolls(toRollInputs(randomFacedRolls(seed, sizeFor(seed), weightsFor(seed))));

const subjectsOf = (r: ReturnType<typeof report>): SubjectFinding[] => {
  if (r.status !== 'ok') return [];
  return r.findings.filter((f): f is SubjectFinding => f.kind !== 'session');
};

describe('findNotableRolls properties', () => {
  test('never reports more than the subject cap', () => {
    forSeeds(200, (seed) => {
      expect(subjectsOf(report(seed)).length).toBeLessThanOrEqual(MAX_SUBJECT_FINDINGS);
    });
  });

  test('every subject has a standard score of at least the threshold, and an expected count of at least 5', () => {
    forSeeds(200, (seed) => {
      for (const f of subjectsOf(report(seed))) {
        expect(Math.abs(f.z)).toBeGreaterThanOrEqual(Z_THRESHOLD);
        expect(f.expected).toBeGreaterThanOrEqual(MIN_EXPECTED_COUNT);
      }
    });
  });

  // Random sessions almost never reach the engine's cold-seven path, so this property does not catch
  // removing the suppression on its own. The example test "a cold seven is not reported, even when it
  // clears the threshold" in findings.test.ts is the guard that does.
  test('a cold seven is never reported', () => {
    forSeeds(200, (seed) => {
      for (const f of subjectsOf(report(seed))) {
        expect(f.key === 'number:7' && f.direction === 'below').toBe(false);
      }
    });
  });

  test('the generator makes sessions with sevens below expectation', () => {
    // Under the cold-seven weights, sevens below expectation must be common enough to test against.
    let sevenLow = 0;
    forSeeds(60, (seed) => {
      const rolls = toRollInputs(randomFacedRolls(seed, 900, COLD_SEVEN_WEIGHTS));
      const sevens = rolls.filter((x) => x.total === 7).length;
      if (sevens < 900 / 6 - 2.5 * Math.sqrt(900 * (1 / 6) * (5 / 6))) sevenLow++;
    });
    expect(sevenLow).toBeGreaterThanOrEqual(1);
  });

  test('the roll order does not change the report', () => {
    forSeeds(200, (seed) => {
      const rolls = toRollInputs(randomFacedRolls(seed, sizeFor(seed), weightsFor(seed)));
      expect(findNotableRolls([...rolls].reverse())).toEqual(findNotableRolls(rolls));
    });
  });

  test('a report survives the payload round trip unchanged', () => {
    forSeeds(200, (seed) => {
      const payload = toPayload(report(seed));
      const wire = JSON.parse(JSON.stringify(payload));
      expect(parseCoachPayload(wire)).toEqual(payload);
    });
  });
});
