import { runBankroll } from '../../bets/bankroll';
import type { SimRoll } from '../../bets/simulate';
import type { Strategy } from '../../bets/strategy';
import { REPLAY_BANKROLL } from './config';

/** A strategy replayed on REPLAY_BANKROLL: where the bankroll ended and what it made. */
export type ReplayResult = {
  ending: number;
  /** ending - REPLAY_BANKROLL. A bust is a loss of the whole bankroll. */
  profit: number;
  busted: boolean;
  /** 1-based roll within the replayed rolls, or null. */
  bustRoll: number | null;
};

export type ReplayBoth = { whole: ReplayResult; heldOut: ReplayResult };

/** Replays a strategy from REPLAY_BANKROLL, starting at a come-out, with play stopping at a bust. */
export function replayProfit(strategy: Strategy, rolls: readonly SimRoll[], tableMinimum: number): ReplayResult {
  const run = runBankroll(strategy, rolls, { bankroll: REPLAY_BANKROLL, tableMinimum });
  return {
    ending: run.endingBankroll,
    profit: run.endingBankroll - REPLAY_BANKROLL,
    busted: run.busted,
    bustRoll: run.bustRoll,
  };
}

/**
 * Two replays: the whole log, and the held-out half on its own (a fresh bankroll from `splitAt`, at
 * a come-out, as walkForward splits it). The held-out one is the fair comparison, because ideas are
 * built from the first half.
 */
export function replayBoth(
  strategy: Strategy,
  rolls: readonly SimRoll[],
  splitAt: number,
  tableMinimum: number,
): ReplayBoth {
  return {
    whole: replayProfit(strategy, rolls, tableMinimum),
    heldOut: replayProfit(strategy, rolls.slice(splitAt), tableMinimum),
  };
}
