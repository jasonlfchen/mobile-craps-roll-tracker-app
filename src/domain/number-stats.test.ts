import { BONETRACKER_TOTALS } from './__fixtures__/bonetracker-rolls';
import { computeNumberStats, STANDARD_DEVIATIONS, waysToRoll } from './number-stats';

// Values from TossStats rows 10–20 for the BoneTracker session (142 rolls).
const SHEET_TOSSED = [4, 11, 13, 13, 27, 26, 12, 14, 9, 11, 2];
const SHEET_PROBABLE = [
  3.9444444444444446, 7.8888888888888893, 11.833333333333334, 15.777777777777779, 19.722222222222221,
  23.666666666666668, 19.722222222222221, 15.777777777777779, 11.833333333333334, 7.8888888888888893,
  3.9444444444444446,
];
const SHEET_DIFFERENCE = [
  0.055555555555555358, 3.1111111111111107, 1.1666666666666661, -2.7777777777777786, 7.2777777777777786,
  2.3333333333333321, -7.7222222222222214, -1.7777777777777786, -2.8333333333333339, 3.1111111111111107,
  -1.9444444444444446,
];

describe('computeNumberStats against the BoneTracker sheet', () => {
  const rows = computeNumberStats(BONETRACKER_TOTALS);

  test('returns one row per total from 2 to 12, in order', () => {
    expect(rows.map((r) => r.total)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  test('tossed counts match TossStats D10:D20', () => {
    expect(rows.map((r) => r.tossed)).toEqual(SHEET_TOSSED);
  });

  test('tossed and probable totals both equal the roll count (142)', () => {
    expect(rows.reduce((sum, r) => sum + r.tossed, 0)).toBe(142);
    expect(rows.reduce((sum, r) => sum + r.probable, 0)).toBeCloseTo(142, 10);
  });

  test('probable counts match TossStats C10:C20', () => {
    rows.forEach((r, i) => expect(r.probable).toBeCloseTo(SHEET_PROBABLE[i], 10));
  });

  test('differences match TossStats E10:E20', () => {
    rows.forEach((r, i) => expect(r.difference).toBeCloseTo(SHEET_DIFFERENCE[i], 10));
  });

  test('the 7 bounds use the binomial SD: about 14.78 to 32.55 for 142 rolls', () => {
    // sd = sqrt(142 × 1/6 × 5/6) ≈ 4.441, so the 2 SD range is 23.67 ± 8.88.
    const seven = rows.find((r) => r.total === 7)!;
    expect(seven.low).toBeCloseTo(14.78, 2);
    expect(seven.high).toBeCloseTo(32.55, 2);
  });

  test('the default is 2 standard deviations', () => {
    expect(STANDARD_DEVIATIONS).toBe(2);
  });
});

describe('waysToRoll', () => {
  test('is 1,2,3,4,5,6,5,4,3,2,1 for totals 2 to 12', () => {
    const ways = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(waysToRoll);
    expect(ways).toEqual([1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1]);
  });
});

describe('computeNumberStats edge cases', () => {
  test('an empty session gives 11 zero rows, all within range', () => {
    const rows = computeNumberStats([]);
    expect(rows).toHaveLength(11);
    expect(rows.every((r) => r.tossed === 0 && r.probable === 0 && r.status === 'within')).toBe(true);
  });

  test('the low bound never goes below zero', () => {
    // For 2 rolls the raw low bound for a 2 is negative; it must clamp to 0.
    const two = computeNumberStats([7, 7]).find((r) => r.total === 2)!;
    expect(two.low).toBe(0);
  });

  test('a number tossed far above its range is above', () => {
    // 5 sevens: the probable count for 7 is 0.83 and the high bound is about 2.5.
    expect(computeNumberStats([7, 7, 7, 7, 7]).find((r) => r.total === 7)!.status).toBe('above');
  });

  test('a number never tossed, after enough rolls, is below its range', () => {
    // 142 sevens: a 2 is expected 3.94 times with a low bound of about 3.29, and it never comes up.
    const two = computeNumberStats(Array(142).fill(7)).find((r) => r.total === 2)!;
    expect(two.tossed).toBe(0);
    expect(two.status).toBe('below');
  });
});
