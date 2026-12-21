/**
 * Configurable payout defaults for the bets engine. Values marked [config] in docs/craps-payouts.md
 * live here; fixed rules (which totals win, Place payouts from the odds) are not configurable.
 * Each payout is the profit ratio `n` in `n:1`.
 */
export type PayoutConfig = {
  /** Field pays on 2. [config] */
  fieldTwo: number;
  /** Field pays on 12. [config] */
  fieldTwelve: number;
  /** Aces (1-1) pays. [config] */
  aces: number;
  /** Boxcars (6-6) pays. [config] */
  boxcars: number;
  /** Ace-deuce (1-2 or 2-1) pays on 3. */
  aceDeuce: number;
  /** Any 7 pays. */
  anySeven: number;
  /** Any craps (2, 3, 12) pays. */
  anyCraps: number;
  /** Hard 4 and hard 10 pay. */
  hardFour: number;
  /** Hard 6 and hard 8 pay. */
  hardSix: number;
  /** A hop on one exact non-double pair (for example 2-4) pays. [config] */
  hopEasy: number;
  /** A hop on one exact double (for example 3-3) pays. [config] */
  hopHard: number;
  /** Buy and Lay commission rate. */
  commissionRate: number;
  /** Auto-buy threshold: a Place bet of at least this amount on an auto-buy point is treated as a Buy. [config] */
  autoBuyMinimum: number;
  /** Points whose Place bet auto-buys at or above autoBuyMinimum. Standard craps: 4 and 10. [config] */
  autoBuyPoints: readonly number[];
  /** Table minimum, used to size Place bets that are set to 'minimum'. [config] */
  tableMinimum: number;
  /** Maximum odds multiple by point. [config] */
  maxOdds: { 4: number; 5: number; 6: number; 8: number; 9: number; 10: number };
};

export const DEFAULT_PAYOUTS: PayoutConfig = {
  fieldTwo: 2,
  fieldTwelve: 3,
  aces: 30,
  boxcars: 30,
  aceDeuce: 15,
  anySeven: 4,
  anyCraps: 7,
  hardFour: 7,
  hardSix: 9,
  hopEasy: 15,
  hopHard: 30,
  commissionRate: 0.05,
  autoBuyMinimum: 20,
  autoBuyPoints: [4, 10],
  tableMinimum: 15,
  maxOdds: { 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3 },
};
