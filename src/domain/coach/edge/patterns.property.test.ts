import { forSeeds } from '@/testUtils/random-sessions';
import { sessionFor } from './__fixtures__/sessions';
import { betweenSevens, patternSubjects } from './patterns';

const SEEDS = 200;

/** Sizes up to about 1,500 rolls. Every tenth seed gets 0 to 6 rolls, so logs with no 7 run too. */
const patternSizeFor = (seed: number) => (seed % 10 === 0 ? seed % 7 : (seed * 53) % 1501);

const reportFor = (seed: number) => {
  const { rolls } = sessionFor(seed, patternSizeFor(seed));
  const patternRolls = rolls.map((r) => ({ total: r.total, double: r.double ?? false }));
  return { rolls: patternRolls, report: betweenSevens(patternRolls) };
};

const nullOrFinite = (z: number | null) => z === null || Number.isFinite(z);

describe('betweenSevens properties', () => {
  test('counts one complete stretch per 7, and leaves out the run after the last 7', () => {
    let empty = 0;
    forSeeds(SEEDS, (seed) => {
      const { rolls, report } = reportFor(seed);
      const sevens = rolls.filter((r) => r.total === 7).length;
      expect(report.rolls).toBe(rolls.length);
      expect(report.stretches).toBe(sevens);
      if (sevens === 0) empty++;
    });
    // Seed sizes must reach a log with no 7, or the empty branch below never runs.
    expect(empty).toBeGreaterThan(0);
  });

  test('the subjects and their order do not depend on the dice', () => {
    const ids = patternSubjects().map((s) => s.id);
    forSeeds(SEEDS, (seed) => {
      expect(reportFor(seed).report.subjects.map((s) => s.id)).toEqual(ids);
    });
  });

  test('shares are in [0, 1], means and rates are not negative, and every z is null or finite', () => {
    forSeeds(SEEDS, (seed) => {
      const { report } = reportFor(seed);
      expect(nullOrFinite(report.seven.z)).toBe(true);
      for (const s of report.subjects) {
        for (const share of [s.shareWithAny, s.fairShareWithAny, s.fairRate]) {
          expect(share).toBeGreaterThanOrEqual(0);
          expect(share).toBeLessThanOrEqual(1);
        }
        if (s.pointOnRate !== null) {
          expect(s.pointOnRate).toBeGreaterThanOrEqual(0);
          expect(s.pointOnRate).toBeLessThanOrEqual(1);
        }
        expect(s.meanPerStretch).toBeGreaterThanOrEqual(0);
        expect(s.fairMeanPerStretch).toBeGreaterThanOrEqual(0);
        expect(s.pointOnRolls).toBeLessThanOrEqual(report.rolls);
        for (const z of [s.meanZ, s.shareZ, s.pointOnZ]) expect(nullOrFinite(z)).toBe(true);
      }
    });
  });
});
