import { mulberry32 } from '@/domain/bets/random';
import type { SimRoll } from '@/domain/bets/simulate';
import type { Face } from '@/domain/dice';
import type { RollInput } from '@/domain/coach/findings';

/** A roll with both faces, as the app stores it. */
export type FacedRoll = { leftDie: Face; rightDie: Face };

/**
 * Random rolls from a seeded generator, so the same seed always gives the same session. `weights[i]`
 * is the relative chance of face i + 1; fair dice when omitted. Biased weights make the findings
 * engine's branches run, because fair random sessions almost never produce a finding.
 */
export function randomFacedRolls(seed: number, count: number, weights?: readonly number[]): FacedRoll[] {
  const rng = mulberry32(seed);
  const w = weights ?? [1, 1, 1, 1, 1, 1];
  const total = w.reduce((sum, x) => sum + x, 0);
  const face = (): Face => {
    let x = rng() * total;
    for (let i = 0; i < 6; i++) {
      x -= w[i];
      if (x < 0) return (i + 1) as Face;
    }
    return 6;
  };
  return Array.from({ length: count }, () => ({ leftDie: face(), rightDie: face() }));
}

/** The engine's input for the same rolls: total, hard way, and the faces. */
export function toRollInputs(rolls: readonly FacedRoll[]): RollInput[] {
  return rolls.map(({ leftDie, rightDie }) => ({
    total: leftDie + rightDie,
    hardWay: leftDie === rightDie ? leftDie + rightDie : null,
    leftDie,
    rightDie,
  }));
}

/** The simulator's input for the same rolls: total, faces and whether they were a double. */
export function toSimRolls(rolls: readonly FacedRoll[]): SimRoll[] {
  return rolls.map(({ leftDie, rightDie }) => ({
    total: leftDie + rightDie,
    faces: [leftDie, rightDie],
    double: leftDie === rightDie,
  }));
}

/**
 * Runs `check` for seeds 1 to `count`. A failure is rethrown with its seed, so it can be reproduced
 * by calling `check` with that seed alone.
 */
export function forSeeds(count: number, check: (seed: number) => void): void {
  for (let seed = 1; seed <= count; seed++) {
    try {
      check(seed);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`property failed at seed ${seed}: ${message}`);
    }
  }
}
