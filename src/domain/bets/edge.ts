import { waysToRoll } from '../number-stats';
import { DEFAULT_PAYOUTS, type PayoutConfig } from './payouts';
import { STANDARD_RULES, type TableRules } from './rules';

/** Point numbers, the totals that can be made the point. */
export type PointNumber = 4 | 5 | 6 | 8 | 9 | 10;

export type BetId =
  | 'pass'
  | 'dontPass'
  | 'odds'
  | 'field'
  | 'anySeven'
  | 'anyCraps'
  | 'aces'
  | 'boxcars'
  | 'aceDeuce'
  | `place${PointNumber}`
  | `buy${PointNumber}`
  | `lay${PointNumber}`
  | 'hardFour'
  | 'hardSix'
  | 'hardEight'
  | 'hardTen'
  | 'hopEasy'
  | 'hopHard';

const TOTAL_COMBINATIONS = 36;
const SEVEN_WAYS = waysToRoll(7);

/** Place payouts are fixed by the true odds (9:5, 7:5, 7:6). */
export const PLACE_PROFIT: Record<PointNumber, number> = {
  4: 9 / 5,
  5: 7 / 5,
  6: 7 / 6,
  8: 7 / 6,
  9: 7 / 5,
  10: 9 / 5,
};

/**
 * Stake unit for an exact Place payout: the denominator of the payout ratio. A 7:6 bet must be a
 * multiple of 6 to pay exactly; 9:5 and 7:5 need multiples of 5.
 */
export const PLACE_UNIT: Record<PointNumber, number> = { 4: 5, 5: 5, 6: 6, 8: 6, 9: 5, 10: 5 };

/**
 * The smallest stake at or above the table minimum that pays a Place bet exactly. A $15 table
 * takes $18 on the 6 or 8 and $15 on the 4, 5, 9 and 10.
 */
export function placeAmount(point: PointNumber, tableMinimum: number): number {
  const unit = PLACE_UNIT[point];
  return Math.ceil(tableMinimum / unit) * unit;
}

/** True odds for Buy, as profit per unit staked (2:1, 3:2, 6:5). */
/** Also the Pass odds profit per unit; Don't Pass lays the reciprocal. */
export const BUY_TRUE_ODDS: Record<PointNumber, number> = { 4: 2, 5: 1.5, 6: 1.2, 8: 1.2, 9: 1.5, 10: 2 };

/** Lay profit per unit risked (1:2, 2:3, 5:6). */
const LAY_PROFIT_PER_RISK: Record<PointNumber, number> = { 4: 0.5, 5: 2 / 3, 6: 5 / 6, 8: 5 / 6, 9: 2 / 3, 10: 0.5 };

/** Probability the point repeats before a 7, given the point has been made (per roll, ignoring others). */
export function pointBeforeSeven(point: number): number {
  const ways = waysToRoll(point);
  return ways / (ways + SEVEN_WAYS);
}

/**
 * Exact house edge for a bet: the expected loss as a fraction of the amount wagered, from the
 * payout config and table rules. Positive means the house wins. Commission-free bets are exact;
 * Buy and Lay include the commission before any dollar rounding.
 */
export function houseEdge(
  bet: BetId,
  payouts: PayoutConfig = DEFAULT_PAYOUTS,
  rules: TableRules = STANDARD_RULES,
): number {
  switch (bet) {
    case 'pass': {
      // Pass wins on a natural, or on a point repeating before a 7. There are no pushes.
      let win = rules.naturals.reduce((sum, total) => sum + waysToRoll(total), 0) / TOTAL_COMBINATIONS;
      for (const p of rules.points) win += (waysToRoll(p) / TOTAL_COMBINATIONS) * pointBeforeSeven(p);
      return 1 - 2 * win;
    }
    case 'dontPass': {
      // Don't pass wins on craps (not pushes), loses on a natural, and pushes on the come-out pushes.
      const pushes = new Set(rules.comeOutPushes);
      let win =
        rules.craps.filter((t) => !pushes.has(t)).reduce((sum, t) => sum + waysToRoll(t), 0) / TOTAL_COMBINATIONS;
      let lose = rules.naturals.reduce((sum, t) => sum + waysToRoll(t), 0) / TOTAL_COMBINATIONS;
      for (const p of rules.points) {
        const share = waysToRoll(p) / TOTAL_COMBINATIONS;
        win += share * (1 - pointBeforeSeven(p));
        lose += share * pointBeforeSeven(p);
      }
      return lose - win;
    }
    case 'odds':
      return 0;
    case 'field': {
      const winning: [number, number][] = [
        [3, 1],
        [4, 1],
        [9, 1],
        [10, 1],
        [11, 1],
        [2, payouts.fieldTwo],
        [12, payouts.fieldTwelve],
      ];
      const expected = winning.reduce((sum, [total, profit]) => sum + waysToRoll(total) * profit, 0);
      const losing = [5, 6, 7, 8].reduce((sum, total) => sum + waysToRoll(total), 0);
      return (losing - expected) / TOTAL_COMBINATIONS;
    }
    case 'anySeven':
      return 1 - (SEVEN_WAYS * (payouts.anySeven + 1)) / TOTAL_COMBINATIONS;
    case 'anyCraps':
      return 1 - ((waysToRoll(2) + waysToRoll(3) + waysToRoll(12)) * (payouts.anyCraps + 1)) / TOTAL_COMBINATIONS;
    case 'aces':
    case 'boxcars': {
      const profit = bet === 'aces' ? payouts.aces : payouts.boxcars;
      return (TOTAL_COMBINATIONS - 1 - profit) / TOTAL_COMBINATIONS;
    }
    case 'aceDeuce':
      return 1 - (waysToRoll(3) * (payouts.aceDeuce + 1)) / TOTAL_COMBINATIONS;
    case 'hardFour':
    case 'hardTen':
      return hardWayEdge(4, payouts.hardFour);
    case 'hardSix':
    case 'hardEight':
      return hardWayEdge(6, payouts.hardSix);
    case 'hopEasy':
      // One exact non-double pair: 2 of 36 outcomes (either die can show either face).
      return 1 - (2 * (payouts.hopEasy + 1)) / TOTAL_COMBINATIONS;
    case 'hopHard':
      // One exact double: 1 of 36 outcomes.
      return 1 - (payouts.hopHard + 1) / TOTAL_COMBINATIONS;
    default:
      return placeOrBuyOrLayEdge(bet, payouts);
  }
}

/** Place bet on a point: wins when the point repeats before a 7. */
function placeEdge(point: PointNumber, profit: number): number {
  return -(pointBeforeSeven(point) * profit - (1 - pointBeforeSeven(point)));
}

/** Hard way: wins when the hard combination arrives before the easy way or a 7. */
function hardWayEdge(total: 4 | 6, profit: number): number {
  const win = 1 / (waysToRoll(total) + SEVEN_WAYS);
  return -(win * profit - (1 - win));
}

function placeOrBuyOrLayEdge(bet: BetId, payouts: PayoutConfig): number {
  const match = /^(place|buy|lay)(4|5|6|8|9|10)$/.exec(bet);
  if (!match) throw new Error(`houseEdge: unsupported bet ${bet}`);
  const point = Number(match[2]) as PointNumber;
  const pointFirst = pointBeforeSeven(point);
  const { commissionRate } = payouts;
  switch (match[1]) {
    case 'place':
      return placeEdge(point, PLACE_PROFIT[point]);
    case 'buy':
      // Wins when the point repeats first. Commission is 5% of the bet, charged only on a win.
      return 1 - pointFirst - pointFirst * (BUY_TRUE_ODDS[point] - commissionRate);
    default:
      // Lay wins when a 7 comes first. Commission is 5% of the amount won, charged only on a win.
      return pointFirst - (1 - pointFirst) * LAY_PROFIT_PER_RISK[point] * (1 - commissionRate);
  }
}
