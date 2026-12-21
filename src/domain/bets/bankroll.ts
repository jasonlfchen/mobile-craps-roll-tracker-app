import { DEFAULT_PAYOUTS } from './payouts';
import { STANDARD_RULES, type TableRules } from './rules';
import { simulate, type SimInput } from './simulate';
import type { Strategy } from './strategy';

export type BankrollOptions = {
  bankroll: number;
  tableMinimum: number;
  rules?: TableRules;
};

/** The bankroll after replaying a strategy over a session's rolls. */
export type BankrollRun = {
  startingBankroll: number;
  /** Never below zero. */
  endingBankroll: number;
  /** Won (positive) or lost through the last roll played. Can be below -startingBankroll: the bust roll can overshoot. */
  net: number;
  /** Stakes on bets that settled, through the last roll played. */
  wagered: number;
  rollCount: number;
  /** Rolls actually played: every roll, or up to and including the bust roll. */
  rollsPlayed: number;
  busted: boolean;
  /** 1-based roll number on which the bankroll reached zero, or null. */
  bustRoll: number | null;
  /** Lowest bankroll reached, never below zero. */
  lowPoint: number;
  peak: number;
  maxDrawdown: number;
  /** Bankroll after each roll, length rollCount + 1; index 0 is the starting bankroll. Zero from the bust on. */
  series: number[];
  /** Set when the starting bankroll is below the table minimum. */
  warning: string | null;
};

/**
 * Replays a strategy over the session's rolls (totals, or rolls with faces for hardway and hop bets)
 * from a starting bankroll. The engine does the betting;
 * this adds the bankroll line: where it ends, where it bottomed out, and the roll that busted it.
 * Play stops at the bust, and the bankroll is never shown below zero.
 */
export function runBankroll(strategy: Strategy, rolls: SimInput, options: BankrollOptions): BankrollRun {
  const { bankroll: start, tableMinimum, rules = STANDARD_RULES } = options;
  const result = simulate(strategy, rolls, { bankroll: start, tableMinimum, rules, payouts: DEFAULT_PAYOUTS });

  // Walk the per-roll changes to find the roll that takes the bankroll to zero.
  let cumulative = 0;
  let rollsPlayed = result.perRoll.length;
  let bustIndex = -1;
  for (let i = 0; i < result.perRoll.length; i++) {
    cumulative += result.perRoll[i];
    if (start + cumulative <= 0) {
      bustIndex = i;
      rollsPlayed = i + 1;
      break;
    }
  }

  const series: number[] = [start];
  let running = start;
  let lowPoint = start;
  let peak = start;
  let maxDrawdown = 0;
  let net = 0;
  for (let i = 0; i < rolls.length; i++) {
    if (i < rollsPlayed) {
      net += result.perRoll[i];
      running = Math.max(0, start + net);
    }
    series.push(running);
    lowPoint = Math.min(lowPoint, running);
    peak = Math.max(peak, running);
    maxDrawdown = Math.max(maxDrawdown, peak - running);
  }

  return {
    startingBankroll: start,
    endingBankroll: series[series.length - 1],
    net,
    wagered: result.wagered,
    rollCount: rolls.length,
    rollsPlayed,
    busted: bustIndex >= 0,
    bustRoll: bustIndex >= 0 ? bustIndex + 1 : null,
    lowPoint,
    peak,
    maxDrawdown,
    series,
    warning: start < tableMinimum ? `The starting bankroll is below the $${tableMinimum} table minimum` : null,
  };
}
