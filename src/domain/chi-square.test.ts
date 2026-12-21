import { chiSquaredSurvival, chiSquaredTest } from './chi-square';

describe('chiSquaredSurvival', () => {
  // Published critical values: the statistic at which the upper tail equals the listed p.
  test.each([
    [31.41, 20, 0.05],
    [28.412, 20, 0.1],
    [49.802, 35, 0.05],
    [3.841, 1, 0.05],
    [11.07, 5, 0.05],
  ])('stat %s with df %s has p about %s', (stat, df, p) => {
    expect(chiSquaredSurvival(stat, df)).toBeCloseTo(p, 3);
  });

  test('a statistic of zero is p = 1, and a huge one is p near 0', () => {
    expect(chiSquaredSurvival(0, 20)).toBeCloseTo(1, 10);
    expect(chiSquaredSurvival(200, 20)).toBeLessThan(1e-10);
  });

  test('rejects zero degrees of freedom', () => {
    expect(() => chiSquaredSurvival(1, 0)).toThrow();
  });
});

describe('chiSquaredTest', () => {
  test('perfectly even counts give a statistic of zero and p of 1', () => {
    const r = chiSquaredTest([10, 10, 10, 10], [0.25, 0.25, 0.25, 0.25]);
    expect(r.statistic).toBeCloseTo(0, 10);
    expect(r.df).toBe(3);
    expect(r.p).toBeCloseTo(1, 6);
  });

  test('a hand-checked case: observed 30/20 against even odds', () => {
    // Expected 25 each: (5^2 + 5^2) / 25 = 2 on 1 degree of freedom.
    const r = chiSquaredTest([30, 20], [0.5, 0.5]);
    expect(r.statistic).toBeCloseTo(2, 10);
    expect(r.df).toBe(1);
    expect(r.p).toBeCloseTo(0.1573, 3);
  });

  test('probabilities must sum to 1 and match the cells', () => {
    expect(() => chiSquaredTest([1, 2], [0.5, 0.6])).toThrow();
    expect(() => chiSquaredTest([1, 2, 3], [0.5, 0.5])).toThrow();
  });
});
