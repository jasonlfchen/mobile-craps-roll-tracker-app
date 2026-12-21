import { BONETRACKER_TOTALS } from './__fixtures__/bonetracker-rolls';
import { BET_GROUPS, computeGroupStats } from './group-stats';

// Values from TossStats rows 25–30 (the sheet's Box Numbers table, which is the app's bet groups) for the BoneTracker session (142 rolls),
// in the order Across, Inside, Outside, Field, Horn, World.
const SHEET_PROBABLE = [
  94.666666666666671, 71, 55.222222222222229, 63.111111111111114, 23.666666666666664, 47.333333333333329,
];
const SHEET_TOSSED = [88, 66, 49, 64, 28, 54];
const SHEET_PERCENT_OF_ROLLS = [
  0.61971830985915488, 0.46478873239436619, 0.34507042253521125, 0.45070422535211269, 0.19718309859154928,
  0.38028169014084506,
];
const SHEET_EXPECTED = [
  0.66666666666666674, 0.5, 0.38888888888888895, 0.44444444444444448, 0.16666666666666666, 0.33333333333333331,
];
const SHEET_DIFFERENCE = [
  -4.694835680751186e-2, -3.5211267605633811e-2, -4.3818466353677699e-2, 6.2597809076682109e-3, 3.0516431924882625e-2,
  4.6948356807511749e-2,
];
const SHEET_GSR = [
  3.3846153846153846, 2.5384615384615383, 1.8846153846153846, 2.4615384615384617, 1.0769230769230769,
  2.0769230769230771,
];

describe('computeGroupStats against the BoneTracker sheet', () => {
  const rows = computeGroupStats(BONETRACKER_TOTALS);

  test('returns the six groups in sheet order', () => {
    expect(rows.map((r) => r.name)).toEqual(['Across', 'Inside', 'Outside', 'Field', 'Horn', 'World']);
  });

  test('tossed counts match TossStats D25:D30', () => {
    expect(rows.map((r) => r.tossed)).toEqual(SHEET_TOSSED);
  });

  test('probable counts match TossStats C25:C30', () => {
    rows.forEach((r, i) => expect(r.probable).toBeCloseTo(SHEET_PROBABLE[i], 10));
  });

  test('percent of rolls matches TossStats E25:E30', () => {
    rows.forEach((r, i) => expect(r.percentOfRolls).toBeCloseTo(SHEET_PERCENT_OF_ROLLS[i], 10));
  });

  test('expected percent matches TossStats G25:G30', () => {
    rows.forEach((r, i) => expect(r.expectedPercent).toBeCloseTo(SHEET_EXPECTED[i], 10));
  });

  test('percent difference matches TossStats I25:I30', () => {
    rows.forEach((r, i) => expect(r.percentDifference).toBeCloseTo(SHEET_DIFFERENCE[i], 10));
  });

  test('GSR matches TossStats K25:K30', () => {
    rows.forEach((r, i) => expect(r.gsr).toBeCloseTo(SHEET_GSR[i], 10));
  });
});

describe('BET_GROUPS', () => {
  test('each group lists the totals the sheet adds up', () => {
    const byName = Object.fromEntries(BET_GROUPS.map((g) => [g.name, g.totals]));
    expect(byName).toEqual({
      Across: [4, 5, 6, 8, 9, 10],
      Inside: [5, 6, 8, 9],
      Outside: [4, 5, 9, 10],
      Field: [2, 3, 4, 9, 10, 11, 12],
      Horn: [2, 3, 11, 12],
      World: [2, 3, 7, 11, 12],
    });
  });
});

describe('computeGroupStats edge cases', () => {
  test('an empty session has zero counts, no percentages and no GSR', () => {
    const rows = computeGroupStats([]);
    expect(rows).toHaveLength(6);
    for (const row of rows) {
      expect(row.tossed).toBe(0);
      expect(row.probable).toBe(0);
      expect(row.percentOfRolls).toBeNull();
      expect(row.percentDifference).toBeNull();
      expect(row.gsr).toBeNull();
    }
  });

  test('expected percent does not depend on the roll count', () => {
    expect(computeGroupStats([]).map((r) => r.expectedPercent)).toEqual(
      computeGroupStats([7, 7, 7]).map((r) => r.expectedPercent),
    );
  });

  test('GSR stays null until a seven is rolled, even when other numbers are tossed', () => {
    const across = computeGroupStats([6, 8, 5]).find((r) => r.name === 'Across')!;
    expect(across.tossed).toBe(3);
    expect(across.gsr).toBeNull();
  });

  test('GSR is the group count divided by the sevens', () => {
    // 6, 8, 5 and 9 are across numbers; two sevens.
    const across = computeGroupStats([6, 8, 7, 5, 7, 9]).find((r) => r.name === 'Across')!;
    expect(across.tossed).toBe(4);
    expect(across.gsr).toBe(2);
  });

  test('the World group counts sevens, the others do not', () => {
    const rows = computeGroupStats([7, 7]);
    const tossed = Object.fromEntries(rows.map((r) => [r.name, r.tossed]));
    expect(tossed).toEqual({ Across: 0, Inside: 0, Outside: 0, Field: 0, Horn: 0, World: 2 });
  });

  test('percent difference is tossed share minus expected share', () => {
    // Ten rolls, six of them across numbers: 60% against 66.7% expected.
    const totals = [7, 6, 8, 7, 4, 10, 5, 2, 12, 9];
    const across = computeGroupStats(totals).find((r) => r.name === 'Across')!;
    expect(across.tossed).toBe(6);
    expect(across.percentOfRolls).toBeCloseTo(0.6, 10);
    expect(across.percentDifference).toBeCloseTo(0.6 - 24 / 36, 10);
  });
});
