import type { RollTotals } from './stats';

/** Bounds are drawn at this many standard deviations, as TossStats!J7 sets. */
export const STANDARD_DEVIATIONS = 2;

export type NumberStatus = 'above' | 'below' | 'within';

export type NumberStat = {
  total: number;
  /** Ways to roll this total with two dice, out of 36. */
  ways: number;
  /** Expected count: rolls × ways ÷ 36. */
  probable: number;
  tossed: number;
  /** tossed − probable. */
  difference: number;
  /** probable − deviations × SD, never below zero. */
  low: number;
  /** probable + deviations × SD. */
  high: number;
  status: NumberStatus;
};

/** Ways to roll a total with two six-sided dice: 2 and 12 have 1 way, 7 has 6. */
export function waysToRoll(total: number): number {
  return 6 - Math.abs(7 - total);
}

/**
 * One row per total 2–12, comparing tossed counts to probable counts. The bounds use the
 * binomial standard deviation sqrt(n·p·(1−p)), where n is the number of rolls. This is
 * deliberately not the sheet's formula, which uses the probable count in place of n.
 */
export function computeNumberStats(totals: RollTotals, deviations = STANDARD_DEVIATIONS): NumberStat[] {
  const rolls = totals.length;
  const rows: NumberStat[] = [];

  for (let total = 2; total <= 12; total++) {
    const ways = waysToRoll(total);
    const p = ways / 36;
    const tossed = totals.filter((t) => t === total).length;
    const probable = rolls * p;
    const sd = Math.sqrt(rolls * p * (1 - p));
    const low = Math.max(0, probable - deviations * sd);
    const high = probable + deviations * sd;
    const status: NumberStatus = tossed > high ? 'above' : tossed < low ? 'below' : 'within';

    rows.push({ total, ways, probable, tossed, difference: tossed - probable, low, high, status });
  }

  return rows;
}
