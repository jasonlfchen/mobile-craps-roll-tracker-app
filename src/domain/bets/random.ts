import type { Face } from '../dice';

/** A small seeded generator (mulberry32). The same seed always gives the same rolls. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Totals from `count` fair two-dice rolls, drawn from the generator. */
export function rollTotals(rng: () => number, count: number): number[] {
  return rollDice(rng, count).map(([a, b]) => a + b);
}

/**
 * Faces from `count` fair two-dice rolls. Draws the generator exactly as `rollTotals` does, so the
 * same seed gives the same totals either way.
 */
export function rollDice(rng: () => number, count: number): [Face, Face][] {
  const dice: [Face, Face][] = [];
  for (let i = 0; i < count; i++) {
    const a = (Math.floor(rng() * 6) + 1) as Face;
    const b = (Math.floor(rng() * 6) + 1) as Face;
    dice.push([a, b]);
  }
  return dice;
}
