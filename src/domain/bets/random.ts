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
  const totals: number[] = [];
  for (let i = 0; i < count; i++) {
    totals.push(Math.floor(rng() * 6) + Math.floor(rng() * 6) + 2);
  }
  return totals;
}
