import { placeAmount, type BetId } from './edge';
import type { HardwayPoint, StrategyBet } from './strategy';

/** The engine's bet id for each hardway point. */
export const HARDWAY_IDS: Record<HardwayPoint, BetId> = { 4: 'hardFour', 6: 'hardSix', 8: 'hardEight', 10: 'hardTen' };

/**
 * How a bet relates to the table minimum.
 * - at-or-above: a wager must be at least the table minimum.
 * - below-allowed: a wager may be below the table minimum.
 * - to-confirm: the owner has not ruled yet; nothing is enforced.
 */
export type MinimumRule = 'at-or-above' | 'below-allowed' | 'to-confirm';

/**
 * The minimum rule for every bet the engine knows. Typed as a Record over BetId, so adding a bet to
 * edge.ts is a compile error until it has a rule here.
 */
export const MINIMUM_RULES: Record<BetId, MinimumRule> = {
  pass: 'at-or-above',
  dontPass: 'at-or-above',
  odds: 'below-allowed',
  field: 'at-or-above',
  anySeven: 'below-allowed',
  anyCraps: 'below-allowed',
  aces: 'below-allowed',
  boxcars: 'below-allowed',
  aceDeuce: 'below-allowed',
  place4: 'at-or-above',
  place5: 'at-or-above',
  place6: 'at-or-above',
  place8: 'at-or-above',
  place9: 'at-or-above',
  place10: 'at-or-above',
  buy4: 'at-or-above',
  buy5: 'at-or-above',
  buy6: 'at-or-above',
  buy8: 'at-or-above',
  buy9: 'at-or-above',
  buy10: 'at-or-above',
  lay4: 'at-or-above',
  lay5: 'at-or-above',
  lay6: 'at-or-above',
  lay8: 'at-or-above',
  lay9: 'at-or-above',
  lay10: 'at-or-above',
  hardFour: 'at-or-above',
  hardSix: 'at-or-above',
  hardEight: 'at-or-above',
  hardTen: 'at-or-above',
  hopEasy: 'below-allowed',
  hopHard: 'below-allowed',
};

/**
 * The first strategy bet that is below the table minimum where the rules require it, as a message
 * for the player, or null when every bet is allowed. Used by the validator and the simulator, so the
 * two cannot disagree.
 */
export function tableMinimumViolation(bets: readonly StrategyBet[], tableMinimum: number): string | null {
  const below = (amount: number) => amount < tableMinimum;
  for (const bet of bets) {
    if (bet.kind === 'line') {
      const id: BetId = bet.line;
      if (MINIMUM_RULES[id] === 'at-or-above' && typeof bet.amount === 'number' && below(bet.amount)) {
        const label = bet.line === 'pass' ? 'a Pass line bet' : "a Don't Pass bet";
        return `${label} cannot be below the table minimum of $${tableMinimum}`;
      }
    } else if (bet.kind === 'place') {
      const id: BetId = `place${bet.point}`;
      if (MINIMUM_RULES[id] === 'at-or-above' && typeof bet.amount === 'number' && below(bet.amount)) {
        return `a Place ${bet.point} bet cannot be below the table minimum of $${tableMinimum}`;
      }
      // A regression must land at or above the minimum, and below where the bet started.
      if (bet.regressTo !== undefined) {
        const floor = placeAmount(bet.point, tableMinimum);
        const regress = bet.regressTo === 'minimum' ? floor : bet.regressTo;
        if (regress < floor) {
          return `a Place ${bet.point} bet cannot regress below the table minimum of $${floor} on the ${bet.point}`;
        }
        const start = bet.amount === 'minimum' ? floor : bet.amount;
        if (regress >= start) {
          return `a Place ${bet.point} regression must drop below its starting $${start}`;
        }
      }
    } else if (bet.kind === 'field') {
      if (MINIMUM_RULES.field === 'at-or-above' && typeof bet.amount === 'number' && below(bet.amount)) {
        return `a field bet cannot be below the table minimum of $${tableMinimum}`;
      }
    } else if (bet.kind === 'hardway') {
      if (
        MINIMUM_RULES[HARDWAY_IDS[bet.point]] === 'at-or-above' &&
        typeof bet.amount === 'number' &&
        below(bet.amount)
      ) {
        return `a Hard ${bet.point} bet cannot be below the table minimum of $${tableMinimum}`;
      }
    } else if (bet.kind === 'hop' || bet.kind === 'hopPair') {
      const id: BetId =
        bet.kind === 'hop'
          ? bet.way === 'hard'
            ? 'hopHard'
            : 'hopEasy'
          : bet.faces[0] === bet.faces[1]
            ? 'hopHard'
            : 'hopEasy';
      if (MINIMUM_RULES[id] === 'at-or-above' && below(bet.amount)) {
        return `a hop bet cannot be below the table minimum of $${tableMinimum}`;
      }
    }
  }
  return null;
}
