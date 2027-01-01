import { waysToRoll } from '../number-stats';
import { houseEdge, placeAmount, PLACE_PROFIT, PLACE_UNIT, pointBeforeSeven, type BetId } from './edge';
import { DEFAULT_PAYOUTS } from './payouts';
import { STANDARD_RULES, type TableRules } from './rules';

/** Table values from docs/craps-payouts.md, given to two decimal places of a percent. */
const TABLE: [BetId, number][] = [
  ['pass', 0.0141],
  ['dontPass', 0.0136],
  ['place4', 0.0667],
  ['place5', 0.04],
  ['place6', 0.0152],
  ['buy4', 0.0167],
  ['buy5', 0.02],
  ['buy6', 0.0227],
  ['lay4', 0.0167],
  ['lay5', 0.02],
  ['lay6', 0.0227],
  ['field', 0.0278],
  ['anySeven', 0.1667],
  ['anyCraps', 0.1111],
  ['aces', 0.1389],
  ['aceDeuce', 0.1111],
  ['hardFour', 0.1111],
  ['hardSix', 0.0909],
];

// Table values are rounded to 0.01%, so allow half of that.
const ROUNDING = 0.00005;

describe('houseEdge against the payout reference table', () => {
  test.each(TABLE)('%s', (bet, expected) => {
    expect(Math.abs(houseEdge(bet) - expected)).toBeLessThanOrEqual(ROUNDING);
  });

  test('pass line is exactly 7/495', () => {
    expect(houseEdge('pass')).toBeCloseTo(7 / 495, 12);
  });

  test('odds bets carry no house edge', () => {
    expect(houseEdge('odds')).toBe(0);
  });

  test('buy and lay on the same point have the same edge before dollar rounding', () => {
    for (const point of [4, 5, 6, 8, 9, 10] as const) {
      expect(houseEdge(`buy${point}`)).toBeCloseTo(houseEdge(`lay${point}`), 12);
    }
  });
});

describe('point probabilities', () => {
  test('a point repeats before a 7 with weight ways / (ways + 6)', () => {
    expect(pointBeforeSeven(4)).toBeCloseTo(1 / 3, 12);
    expect(pointBeforeSeven(6)).toBeCloseTo(5 / 11, 12);
  });

  test('the 36 combinations sum to the dice total', () => {
    const total = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].reduce((sum, t) => sum + waysToRoll(t), 0);
    expect(total).toBe(36);
  });
});

describe('configurable payouts change the edge', () => {
  test('Field with 2:1 on 2 and 2:1 on 12 is 5.56%', () => {
    const edge = houseEdge('field', { ...DEFAULT_PAYOUTS, fieldTwelve: 2 });
    expect(Math.abs(edge - 0.0556)).toBeLessThanOrEqual(ROUNDING);
  });

  test('Field with 3:1 on both 2 and 12 is 0%', () => {
    const edge = houseEdge('field', { ...DEFAULT_PAYOUTS, fieldTwo: 3 });
    expect(edge).toBeCloseTo(0, 12);
  });

  test('Boxcars at 25:1 has a higher edge than Aces at 30:1', () => {
    const payouts = { ...DEFAULT_PAYOUTS, boxcars: 25, aces: 30 };
    expect(houseEdge('boxcars', payouts)).toBe(10 / 36);
    expect(houseEdge('aces', payouts)).toBe(5 / 36);
  });

  test('Ace-Deuce at 14:1 leaves the Hard Four edge unchanged', () => {
    const payouts = { ...DEFAULT_PAYOUTS, aceDeuce: 14 };
    expect(houseEdge('aceDeuce', payouts)).toBeCloseTo(1 / 6, 12);
    expect(houseEdge('hardFour', payouts)).toBeCloseTo(1 / 9, 12);
  });

  test('Aces at 31:1 is 11.11%', () => {
    const edge = houseEdge('aces', { ...DEFAULT_PAYOUTS, aces: 31 });
    expect(Math.abs(edge - 0.1111)).toBeLessThanOrEqual(ROUNDING);
  });
});

describe('table rules change the pass-line edge', () => {
  // Crapless rules, defined inline to prove the edge reads its rules. Not shipped.
  const CRAPLESS: TableRules = {
    naturals: [7],
    craps: [],
    points: [2, 3, 4, 5, 6, 8, 9, 10, 11, 12],
    comeOutPushes: [],
  };

  test('standard rules give 7/495', () => {
    expect(houseEdge('pass', DEFAULT_PAYOUTS, STANDARD_RULES)).toBeCloseTo(7 / 495, 12);
  });

  test('crapless pass line is 1 - 2 * (6 + sum of point wins) / 36, about 5.38%', () => {
    // Come-out 7 wins (6/36). Each point now also includes 2, 3, 11 and 12, which win with
    // chance 1/7, 2/8, 2/8 and 1/7: (6 + 11.03) / 36 = 0.4731. Standard is (8 + 9.75) / 36 = 0.4929.
    // Edge = 1 - 2 * win.
    expect(houseEdge('pass', DEFAULT_PAYOUTS, CRAPLESS)).toBeCloseTo(0.053824, 5);
  });
});

describe('unknown bets', () => {
  test('throws instead of returning a silent edge', () => {
    expect(() => houseEdge('place7' as BetId)).toThrow('unsupported bet');
  });
});

describe('place sizing', () => {
  test('the stake unit is the denominator of each place payout, so the payout is a whole number', () => {
    for (const point of [4, 5, 6, 8, 9, 10] as const) {
      expect(Number.isInteger(PLACE_PROFIT[point] * PLACE_UNIT[point])).toBe(true);
    }
  });

  test('$15 table: Place 6 and 8 take $18, the others take $15', () => {
    expect(placeAmount(6, 15)).toBe(18);
    expect(placeAmount(8, 15)).toBe(18);
    expect(placeAmount(4, 15)).toBe(15);
    expect(placeAmount(5, 15)).toBe(15);
    expect(placeAmount(9, 15)).toBe(15);
    expect(placeAmount(10, 15)).toBe(15);
  });

  test('$25 table: Place 6 and 8 take $30, Place 4 and 5 take $25', () => {
    expect(placeAmount(6, 25)).toBe(30);
    expect(placeAmount(4, 25)).toBe(25);
    expect(placeAmount(5, 25)).toBe(25);
  });

  test('the auto-buy threshold is $20 and applies to 4 and 10 only', () => {
    expect(DEFAULT_PAYOUTS.autoBuyMinimum).toBe(20);
    expect(DEFAULT_PAYOUTS.autoBuyPoints).toEqual([4, 10]);
  });
});
