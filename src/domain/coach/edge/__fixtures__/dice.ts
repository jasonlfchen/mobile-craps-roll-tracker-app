import type { Face } from '../../../dice';
import { mulberry32, rollDice } from '../../../bets/random';
import type { SimRoll } from '../../../bets/simulate';

const toRoll = ([a, b]: [Face, Face]): SimRoll => ({ total: a + b, faces: [a, b], double: a === b });

/** Fair dice with faces, from a seed. */
export function fairRolls(seed: number, count: number): SimRoll[] {
  return rollDice(mulberry32(seed), count).map(toRoll);
}

/**
 * Dice that throw fewer 7s: when a 7 comes up it is thrown again with chance `rethrow`. With 0.3 the
 * 7 rate is about 12.2% instead of 16.7%.
 */
export function fewerSevens(seed: number, count: number, rethrow: number): SimRoll[] {
  const rng = mulberry32(seed);
  const rolls: SimRoll[] = [];
  while (rolls.length < count) {
    let [dice] = rollDice(rng, 1);
    if (dice[0] + dice[1] === 7 && rng() < rethrow) [dice] = rollDice(rng, 1);
    rolls.push(toRoll(dice));
  }
  return rolls;
}
