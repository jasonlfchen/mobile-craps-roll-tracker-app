import type { Face } from './dice';

/**
 * Face combinations that ignore which die is which. A roll of 6 and 4 is the same combination as 4 and 6,
 * so the analysis reads "dice 1 and dice 2" instead of "left and right". The 21 outcomes are the six
 * doubles (probability 1/36 each) and the fifteen mixed pairs (2/36 each, because either die can show
 * the lower face).
 */
export type FaceComboOutcome = {
  /** Lower face first, for example "2-5". */
  key: string;
  low: Face;
  high: Face;
  /** Probability for a fair pair of dice. Sums to 1 over all outcomes. */
  probability: number;
};

/** Order-free key for two faces: the same key whichever die shows which face. */
export function faceComboKey(a: Face, b: Face): string {
  return `${Math.min(a, b)}-${Math.max(a, b)}`;
}

const FACES: readonly Face[] = [1, 2, 3, 4, 5, 6];

export const FACE_COMBOS: readonly FaceComboOutcome[] = FACES.flatMap((low) =>
  FACES.filter((high) => high >= low).map((high) => ({
    key: faceComboKey(low, high),
    low,
    high,
    probability: low === high ? 1 / 36 : 2 / 36,
  })),
);

/** The roll fields the combination count reads. Both `Roll` and `StoredRoll` satisfy this. */
export type FaceComboRoll = { leftDie: Face; rightDie: Face };

/**
 * Counts each outcome in FACE_COMBOS, in the same order. Rolls are read without regard to which die
 * shows which face, so a roll with left 6 and right 4 counts toward "4-6".
 */
export function faceComboCounts(rolls: readonly FaceComboRoll[]): number[] {
  const counts = FACE_COMBOS.map(() => 0);
  const index = new Map(FACE_COMBOS.map((outcome, i) => [outcome.key, i]));
  for (const roll of rolls) {
    const i = index.get(faceComboKey(roll.leftDie, roll.rightDie));
    if (i === undefined) throw new Error(`no face combination for ${roll.leftDie}-${roll.rightDie}`);
    counts[i] += 1;
  }
  return counts;
}

/**
 * The ordered version: 36 outcomes, left die first. Used only as a cross-check against the workbook,
 * which tests ordered combinations.
 */
export function orderedFaceComboCounts(rolls: readonly FaceComboRoll[]): number[] {
  const counts = Array.from({ length: 36 }, () => 0);
  for (const roll of rolls) counts[(roll.leftDie - 1) * 6 + (roll.rightDie - 1)] += 1;
  return counts;
}
