import { placeAmount } from './edge';
import { hopCombos } from './hops';
import type { PressStyle, Strategy, StrategyBet, Timing } from './strategy';

const TIMING_TEXT: Record<Timing, string | null> = {
  always: null,
  pointOn: 'point on',
  comeOut: 'come-out only',
};

const money = (amount: number) => `$${amount}`;
const pair = ([a, b]: readonly [number, number]) => `${Math.min(a, b)}-${Math.max(a, b)}`;

/** "full press ×2", "half press ×1 as a group", or null for a bet that is not pressed. */
function pressText(presses: number | undefined, style: PressStyle | undefined, group: boolean): string | null {
  if (!presses) return null;
  return `${style ?? 'full'} press ×${presses}${group ? ' as a group' : ''}`;
}

/**
 * One bet in plain words, with its dollar amount at this table, such as "Place 6 ($18, point on)"
 * or "Hop easy 8: 2-6 and 3-5 ($1 each)". Written from the bet itself, never from a name the model gave.
 */
export function describeBet(bet: StrategyBet, tableMinimum: number): string {
  const timing = 'when' in bet && bet.when ? TIMING_TEXT[bet.when] : null;
  const details = (...parts: (string | null | false)[]) => parts.filter(Boolean).join(', ');
  const flat = (amount: number | 'minimum') => money(amount === 'minimum' ? tableMinimum : amount);

  switch (bet.kind) {
    case 'place': {
      const amount = bet.amount === 'minimum' ? placeAmount(bet.point, tableMinimum) : bet.amount;
      const regress =
        bet.regressTo === undefined
          ? null
          : `regress to ${money(bet.regressTo === 'minimum' ? placeAmount(bet.point, tableMinimum) : bet.regressTo)}`;
      const presses = pressText(bet.presses, bet.pressStyle, bet.pressScope === 'group');
      const regressThenPress = regress && presses ? `${regress}, then ${presses}` : (regress ?? presses);
      return `Place ${bet.point} (${details(money(amount), regressThenPress, timing)})`;
    }
    case 'hardway':
      return `Hard ${bet.point} (${details(flat(bet.amount), pressText(bet.presses, bet.pressStyle, false), timing)})`;
    case 'field':
      return `Field (${details(flat(bet.amount), timing)})`;
    case 'anySeven':
      return `Any 7 (${details(money(bet.amount), timing)})`;
    case 'hop': {
      const combos = hopCombos(bet.total, bet.way).map(pair);
      const each = combos.length > 1 ? `${money(bet.amount)} each` : money(bet.amount);
      return `Hop ${bet.way} ${bet.total}: ${combos.join(' and ')} (${details(each, timing)})`;
    }
    case 'hopPair':
      return `Hop ${pair(bet.faces)} (${details(money(bet.amount), timing)})`;
    case 'line': {
      const name = bet.line === 'pass' ? 'Pass line' : "Don't pass";
      const odds = bet.odds === 'none' ? null : bet.odds === 'max' ? 'max odds' : `${bet.odds}x odds`;
      const progression = bet.progression === 'martingale' ? `martingale up to ${bet.maxDoublings} doublings` : null;
      return `${name} (${details(flat(bet.amount), odds, progression)})`;
    }
  }
}

/** Every bet in a strategy, one after another. */
export function describeBets(strategy: Strategy, tableMinimum: number): string {
  return strategy.bets.map((bet) => describeBet(bet, tableMinimum)).join(' · ');
}
