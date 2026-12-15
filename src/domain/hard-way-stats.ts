export type HardWayId = 'h4' | 'h6' | 'h8' | 'h10' | 'aces' | 'boxcars';

export type HardWay = {
  id: HardWayId;
  /** Name as the sheet shows it: H4, H6, H8, H10, Aces, Boxcars. */
  name: string;
  /** The total of the double: 2-2 is 4, 1-1 (Aces) is 2, 6-6 (Boxcars) is 12. */
  total: number;
};

/** The rows of the "Hard Way Numbers" table, TossStats L25:L30, in sheet order. */
export const HARD_WAYS: readonly HardWay[] = [
  { id: 'h4', name: 'H4', total: 4 },
  { id: 'h6', name: 'H6', total: 6 },
  { id: 'h8', name: 'H8', total: 8 },
  { id: 'h10', name: 'H10', total: 10 },
  { id: 'aces', name: 'Aces', total: 2 },
  { id: 'boxcars', name: 'Boxcars', total: 12 },
];

/** Each hard way is one of the 36 dice combinations. The sheet shows this as 2.78% (TossStats P25:P30). */
export const HARD_WAY_EXPECTED_PERCENT = 1 / 36;

export type HardWayStat = {
  id: HardWayId;
  name: string;
  total: number;
  /** Rolls that came up as this hard way. Sheet column M (Count). */
  tossed: number;
  /** tossed ÷ rolls, as a fraction from 0 to 1. Null with no rolls. Sheet column N. */
  percentOfRolls: number | null;
  /** 1 ÷ 36, as a fraction. Sheet column P. */
  expectedPercent: number;
};

/**
 * One row per hard way. `hardWays` has one entry per roll, in order: the hard-way number
 * (as `RollAnalysis.hardWay` gives it) or null when the dice differ. Its length is the roll count.
 */
export function computeHardWayStats(hardWays: readonly (number | null)[]): HardWayStat[] {
  const rolls = hardWays.length;

  return HARD_WAYS.map((hardWay) => {
    const tossed = hardWays.filter((h) => h === hardWay.total).length;
    return {
      id: hardWay.id,
      name: hardWay.name,
      total: hardWay.total,
      tossed,
      percentOfRolls: rolls > 0 ? tossed / rolls : null,
      expectedPercent: HARD_WAY_EXPECTED_PERCENT,
    };
  });
}
