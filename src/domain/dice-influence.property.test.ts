import { randomFacedRolls, forSeeds, type FacedRoll } from '@/testUtils/random-sessions';

import { diceInfluence, influenceLabel } from './dice-influence';

/** Session sizes from 100 to about 800 rolls, so both the too-few and the tested branches run. */
const sizeFor = (seed: number) => 100 + ((seed * 37) % 700);

/** Biased and fair faces, cycled by seed, so the spread varies across the run. */
const weightsFor = (seed: number) => {
  const profiles = [undefined, [1, 1, 1, 1, 1, 1.4], [1.5, 1, 1, 1, 1, 1], [1, 1.2, 1, 1, 1.2, 1]];
  return profiles[seed % profiles.length];
};

const session = (seed: number): FacedRoll[] => randomFacedRolls(seed, sizeFor(seed), weightsFor(seed));

describe('diceInfluence properties', () => {
  // The headline test ignores which die is which. The `ordered` cross-check does not, by design: it is
  // the workbook's left-right test. So only the headline fields are required to match.
  test('swapping dice 1 and dice 2 on every roll never changes the headline result', () => {
    forSeeds(200, (seed) => {
      const rolls = session(seed);
      const swapped = rolls.map((r) => ({ leftDie: r.rightDie, rightDie: r.leftDie }));
      const a = diceInfluence(rolls);
      const b = diceInfluence(swapped);
      if (a.status !== 'ok' || b.status !== 'ok') {
        expect(b).toEqual(a);
        return;
      }
      expect({ cells: b.cells, statistic: b.statistic, df: b.df, p: b.p, label: b.label }).toEqual({
        cells: a.cells,
        statistic: a.statistic,
        df: a.df,
        p: a.p,
        label: a.label,
      });
    });
  });

  test('the observed counts add up to the roll count, and so do the expected counts', () => {
    forSeeds(200, (seed) => {
      const rolls = session(seed);
      const r = diceInfluence(rolls);
      if (r.status !== 'ok') return;
      expect(r.cells.reduce((sum, c) => sum + c.observed, 0)).toBe(rolls.length);
      expect(r.cells.reduce((sum, c) => sum + c.expected, 0)).toBeCloseTo(rolls.length, 6);
    });
  });

  test('p is always between 0 and 1, and the label follows from it', () => {
    forSeeds(200, (seed) => {
      const r = diceInfluence(session(seed));
      if (r.status !== 'ok') return;
      expect(r.p).toBeGreaterThanOrEqual(0);
      expect(r.p).toBeLessThanOrEqual(1);
      expect(r.label).toBe(influenceLabel(r.p));
    });
  });

  test('the order of the rolls never changes the result', () => {
    forSeeds(200, (seed) => {
      const rolls = session(seed);
      expect(diceInfluence([...rolls].reverse())).toEqual(diceInfluence(rolls));
    });
  });

  test('a session under 180 rolls is never tested', () => {
    forSeeds(50, (seed) => {
      const rolls = randomFacedRolls(seed, 179 - (seed % 100));
      expect(diceInfluence(rolls).status).toBe('too-few-rolls');
    });
  });
});
