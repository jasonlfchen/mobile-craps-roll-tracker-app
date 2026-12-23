import type { SimRoll } from '../../../bets/simulate';
import { randomFacedRolls, toSimRolls } from '@/testUtils/random-sessions';
import { fewerSevens } from './dice';

/** A random session for the Edge finder's property tests, and the knobs that made it. */
export type EdgeSession = { rolls: SimRoll[]; tableMinimum: number; hasFaces: boolean };

const TABLE_MINIMUMS = [5, 10, 15, 25] as const;

/** Face weights cycled by seed. Undefined is fair dice; the others lean on a face or two. */
const WEIGHTS: (readonly number[] | undefined)[] = [
  undefined,
  [1, 1, 1, 1, 1, 3],
  [1.6, 1, 1, 1, 1, 1],
  [1, 1.3, 1, 1, 1.3, 1],
];

/** Sizes from 300 to about 1,500 rolls, so some sessions fall below the Edge finder's minimum. */
export const sizeFor = (seed: number) => 300 + ((seed * 53) % 1201);

/**
 * Rolls of one size and bias, cycled by seed: fair and biased faces, and every fifth seed dice that
 * throw 7s half as often, so some bets hold up. Every third seed drops the faces, so the exact-pair
 * hops leave the table.
 */
export function sessionFor(seed: number, size: number = sizeFor(seed)): EdgeSession {
  const hasFaces = seed % 3 !== 0;
  return {
    rolls: withFaces(facedRolls(seed, size), hasFaces),
    tableMinimum: TABLE_MINIMUMS[seed % TABLE_MINIMUMS.length],
    hasFaces,
  };
}

const facedRolls = (seed: number, size: number): SimRoll[] =>
  seed % 5 === 0
    ? fewerSevens(seed, size, 0.5)
    : toSimRolls(randomFacedRolls(seed, size, WEIGHTS[seed % WEIGHTS.length]));

const withFaces = (rolls: SimRoll[], keep: boolean): SimRoll[] =>
  keep ? rolls : rolls.map(({ total, double }) => ({ total, double }));

/** The same session with one half swapped for another seed's rolls of the same length. */
export function swapHalf(
  session: EdgeSession,
  splitAt: number,
  which: 'first' | 'held-out',
  otherSeed: number,
): SimRoll[] {
  const other = withFaces(facedRolls(otherSeed, session.rolls.length), session.hasFaces);
  return which === 'first'
    ? [...other.slice(0, splitAt), ...session.rolls.slice(splitAt)]
    : [...session.rolls.slice(0, splitAt), ...other.slice(splitAt)];
}
