import { DEFAULT_PAYOUTS, type PayoutConfig } from '../../bets/payouts';
import { mulberry32, rollDice } from '../../bets/random';
import { simulate, type SimRoll } from '../../bets/simulate';
import type { Strategy, StrategyBet } from '../../bets/strategy';
import { fairEdgeOfBet } from './edge-table';

/** Fair rolls used only to weigh bets by their action. Action counts settle far faster than results. */
const WEIGHT_ROLLS = 30_000;
const WEIGHT_SEED = 20261221;

let sample: SimRoll[] | null = null;
function fairSample(): SimRoll[] {
  sample ??= rollDice(mulberry32(WEIGHT_SEED), WEIGHT_ROLLS).map(([a, b]) => ({
    total: a + b,
    faces: [a, b],
    double: a === b,
  }));
  return sample;
}

const alone = (strategy: Strategy, bet: StrategyBet): Strategy => ({ ...strategy, bets: [bet] });

/**
 * A strategy's house edge on fair dice, as a share of the money wagered. Each bet's edge is exact,
 * from the closed forms. The bets are weighed by the action each one gets on a fixed fair sample, so
 * a strategy of one bet, or of bets with the same edge (Place 6 and 8), gives the closed form exactly.
 * Odds behind a line bet are free: the line's edge applies to the flat stake only. Presses and
 * progressions change amounts, not a bet's edge.
 */
export function fairHouseEdge(
  strategy: Strategy,
  tableMinimum: number,
  payouts: PayoutConfig = DEFAULT_PAYOUTS,
): number {
  const rolls = fairSample();
  const options = { tableMinimum, payouts };
  let edgeDollars = 0;
  let action = 0;
  for (const bet of strategy.bets) {
    const wagered = simulate(alone(strategy, bet), rolls, options).wagered;
    const flat =
      bet.kind === 'line' && bet.odds !== 'none'
        ? simulate(alone(strategy, { ...bet, odds: 'none' }), rolls, options).wagered
        : wagered;
    edgeDollars += fairEdgeOfBet(bet, tableMinimum, payouts) * flat;
    action += wagered;
  }
  return action > 0 ? edgeDollars / action : 0;
}
