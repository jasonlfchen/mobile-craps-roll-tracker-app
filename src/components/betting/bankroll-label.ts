import type { BankrollRun } from '@/domain/bets/bankroll';

import { formatDollars } from './money';

const rolls = (count: number) => (count === 1 ? '1 roll' : `${count} rolls`);

/**
 * The spoken summary of the bankroll chart, so a screen reader gets the result in one item:
 * "Bankroll chart, Field only. Starts at $500. Ends at $515 after 4 rolls. Lowest point $470."
 */
export function bankrollLabel(run: BankrollRun, strategyName: string): string {
  const start = `Starts at ${formatDollars(run.startingBankroll)}.`;
  if (run.rollCount === 0) return `Bankroll chart, ${strategyName}. ${start} No rolls yet.`;
  const outcome = run.busted
    ? `Busted on roll ${run.bustRoll}.`
    : `Ends at ${formatDollars(run.endingBankroll)} after ${rolls(run.rollsPlayed)}.`;
  return `Bankroll chart, ${strategyName}. ${start} ${outcome} Lowest point ${formatDollars(run.lowPoint)}.`;
}
