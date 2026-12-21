import { BONETRACKER_ROLLS } from './__fixtures__/bonetracker-rolls';
import { computeHardWayStats, HARD_WAY_EXPECTED_PERCENT, HARD_WAYS } from './hard-way-stats';

// Values from TossStats rows 25–30 (Hard Way Numbers) for the BoneTracker session (142 rolls),
// in the order H4, H6, H8, H10, Aces, Boxcars.
const SHEET_TOSSED = [3, 5, 3, 4, 4, 2];
const SHEET_PERCENT_OF_ROLLS = [
  0.021126760563380281, 0.035211267605633804, 0.021126760563380281, 0.028169014084507043, 0.028169014084507043,
  0.014084507042253521,
];

describe('computeHardWayStats against the BoneTracker sheet', () => {
  const hardWays = BONETRACKER_ROLLS.map((r) => r.expected.hardWay);
  const rows = computeHardWayStats(hardWays);

  test('returns the six hard ways in sheet order', () => {
    expect(rows.map((r) => r.name)).toEqual(['H4', 'H6', 'H8', 'H10', 'Aces', 'Boxcars']);
  });

  test('counts match TossStats M25:M30', () => {
    expect(rows.map((r) => r.tossed)).toEqual(SHEET_TOSSED);
  });

  test('percent of rolls matches TossStats N25:N30', () => {
    rows.forEach((r, i) => expect(r.percentOfRolls).toBeCloseTo(SHEET_PERCENT_OF_ROLLS[i], 10));
  });

  test('expected percent is 1 in 36 (2.78%) for every row', () => {
    for (const row of rows) expect(row.expectedPercent).toBeCloseTo(0.0278, 4);
    expect(HARD_WAY_EXPECTED_PERCENT).toBeCloseTo(1 / 36, 12);
  });
});

describe('HARD_WAYS', () => {
  test('maps each name to the total of its double', () => {
    expect(HARD_WAYS.map((h) => [h.name, h.total])).toEqual([
      ['H4', 4],
      ['H6', 6],
      ['H8', 8],
      ['H10', 10],
      ['Aces', 2],
      ['Boxcars', 12],
    ]);
  });
});

describe('computeHardWayStats edge cases', () => {
  test('an empty session has zero counts and no percentages', () => {
    const rows = computeHardWayStats([]);
    expect(rows).toHaveLength(6);
    for (const row of rows) {
      expect(row.tossed).toBe(0);
      expect(row.percentOfRolls).toBeNull();
    }
  });

  test('rolls that are not doubles are not counted but do count toward the roll total', () => {
    const rows = computeHardWayStats([null, null, 6, null]);
    expect(rows.find((r) => r.name === 'H6')!.tossed).toBe(1);
    expect(rows.find((r) => r.name === 'H6')!.percentOfRolls).toBeCloseTo(0.25, 10);
    expect(rows.filter((r) => r.name !== 'H6').every((r) => r.tossed === 0)).toBe(true);
  });

  test('a hard way that never came up has 0 tossed and 0%', () => {
    const row = computeHardWayStats([4, 4]).find((r) => r.name === 'H10')!;
    expect(row.tossed).toBe(0);
    expect(row.percentOfRolls).toBe(0);
  });

  test('a double 7 is impossible, so an unknown hard-way number is ignored', () => {
    const rows = computeHardWayStats([7, 3]);
    expect(rows.every((r) => r.tossed === 0)).toBe(true);
  });
});
