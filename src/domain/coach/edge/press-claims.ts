import type { Strategy, StrategyBet } from '../../bets/strategy';
import type { IdeasPayload, IdeasPress } from './ideas-payload';
import { numbersIn } from './ideas-prompt';

type Pressable = Extract<StrategyBet, { kind: 'place' | 'hardway' }>;

const isPressable = (bet: StrategyBet): bet is Pressable => bet.kind === 'place' || bet.kind === 'hardway';

/**
 * How a bet presses, leaving out its amount and timing: the parts a press entry's profit depends on.
 * Two bets with the same shape press the same way.
 */
export function pressShape(bet: Pressable): string {
  const presses = bet.presses ?? 0;
  const style = presses > 0 ? (bet.pressStyle ?? 'full') : '-';
  const regress = bet.kind === 'place' && bet.regressTo !== undefined ? 'regress' : '-';
  const scope = bet.kind === 'place' && presses > 0 ? (bet.pressScope ?? 'self') : '-';
  return `${bet.kind} ${bet.point} ${presses} ${style} ${regress} ${scope}`;
}

/** Whether the strategy has every bet of the press entry, pressed the same way. */
export function makesPress(strategy: Strategy, entry: IdeasPress): boolean {
  const shapes = new Set(strategy.bets.filter(isPressable).map(pressShape));
  return entry.bets.filter(isPressable).every((bet) => shapes.has(pressShape(bet)));
}

/**
 * Problems with how a rationale cites press results, or an empty list. A press entry's profit counts
 * as cited when the rationale quotes it and no other figure in the payload has that number, so a
 * coincidence cannot reject an idea. Small numbers (1 to 12) name totals and are skipped.
 */
export function pressClaimProblems(
  rationale: string,
  strategy: Strategy,
  payload: IdeasPayload,
  payloadText: string,
): string[] {
  const problems: string[] = [];
  const quoted = new Set(numbersIn(rationale));
  const counts = new Map<string, number>();
  for (const n of numbersIn(payloadText)) counts.set(n, (counts.get(n) ?? 0) + 1);

  for (const entry of payload.presses) {
    const profit = String(Math.abs(entry.profit));
    if (Math.abs(entry.profit) <= 12 || counts.get(profit) !== 1 || !quoted.has(profit)) continue;
    if (!makesPress(strategy, entry)) {
      problems.push(
        `the rationale quotes the ${entry.bet}, ${entry.style} result (${profit}), but the bets do not press that way: copy that entry's bets from presses, or drop the number`,
      );
    }
  }

  const regresses = strategy.bets.some((bet) => bet.kind === 'place' && bet.regressTo !== undefined);
  if (/\bregress/i.test(rationale) && !regresses) {
    problems.push('the rationale mentions a regression, but no bet sets regressTo');
  }
  return problems;
}
