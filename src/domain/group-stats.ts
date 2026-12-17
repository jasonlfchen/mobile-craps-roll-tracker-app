import { waysToRoll } from './number-stats';
import type { RollTotals } from './stats';

export type BetGroupId = 'across' | 'inside' | 'outside' | 'field' | 'horn' | 'world';

export type BetGroup = {
  id: BetGroupId;
  name: string;
  /** The dice totals that count toward this group. */
  totals: readonly number[];
};

/**
 * The bet groups in the sheet's "Box Numbers" table, TossStats A25:A30. Each is a sum of the number
 * rows 10–20 (totals 2–12) in the sheet.
 */
export const BET_GROUPS: readonly BetGroup[] = [
  { id: 'across', name: 'Across', totals: [4, 5, 6, 8, 9, 10] },
  { id: 'inside', name: 'Inside', totals: [5, 6, 8, 9] },
  { id: 'outside', name: 'Outside', totals: [4, 5, 9, 10] },
  { id: 'field', name: 'Field', totals: [2, 3, 4, 9, 10, 11, 12] },
  { id: 'horn', name: 'Horn', totals: [2, 3, 11, 12] },
  { id: 'world', name: 'World', totals: [2, 3, 7, 11, 12] },
];

export type GroupStat = {
  id: BetGroupId;
  name: string;
  totals: readonly number[];
  /** Expected count: rolls × expectedPercent. Sheet column C (P.Count). */
  probable: number;
  /** Rolls whose total is in the group. Sheet column D (A.Count). */
  tossed: number;
  /** tossed ÷ rolls, as a fraction from 0 to 1. Null with no rolls. Sheet column E. */
  percentOfRolls: number | null;
  /** Ways to make the group's totals ÷ 36, as a fraction. Sheet column G. */
  expectedPercent: number;
  /** percentOfRolls − expectedPercent, in fractions (0.05 is 5 points). Null with no rolls. Sheet column I. */
  percentDifference: number | null;
  /** Group-to-seven ratio: tossed ÷ sevens. Null until a seven is rolled. Sheet column K (GSR). */
  gsr: number | null;
};

/** One row per bet group, comparing how often its numbers were tossed with how often they should be. */
export function computeGroupStats(totals: RollTotals): GroupStat[] {
  const rolls = totals.length;
  const sevens = totals.filter((t) => t === 7).length;

  return BET_GROUPS.map((group) => {
    const ways = group.totals.reduce((sum, total) => sum + waysToRoll(total), 0);
    const expectedPercent = ways / 36;
    const tossed = totals.filter((t) => group.totals.includes(t)).length;
    const percentOfRolls = rolls > 0 ? tossed / rolls : null;

    return {
      id: group.id,
      name: group.name,
      totals: group.totals,
      probable: rolls * expectedPercent,
      tossed,
      percentOfRolls,
      expectedPercent,
      percentDifference: percentOfRolls == null ? null : percentOfRolls - expectedPercent,
      gsr: sevens > 0 ? tossed / sevens : null,
    };
  });
}
