import { chiSquaredTest } from './chi-square';
import { FACE_COMBOS, type FaceComboRoll, faceComboCounts, orderedFaceComboCounts } from './face-combos';

/**
 * Does the spread of face pairs look like fair dice? A low p-value means the pairs are unevenly spread.
 * It does not say why: a biased die and a shooter who influences the faces both produce uneven counts.
 */

/** Below this p-value the spread is called an influence signal. */
export const INFLUENCE_SIGNAL_P = 0.05;
/** Below this p-value, but not the signal line, it is called a possible influence. */
export const POSSIBLE_INFLUENCE_P = 0.1;
/**
 * Fewest rolls for the test. Each double is expected at n / 36, so 180 rolls gives every double an
 * expected count of at least 5, the usual rule for a chi-squared test.
 */
export const MIN_INFLUENCE_ROLLS = 180;

export type InfluenceLabel = 'influence' | 'possible' | 'random';

export type DiceInfluence =
  | { status: 'too-few-rolls'; rollCount: number; minRolls: number }
  | {
      status: 'ok';
      rollCount: number;
      /** The headline test: 21 side-agnostic outcomes. */
      statistic: number;
      df: number;
      p: number;
      label: InfluenceLabel;
      /** Observed and expected counts for each outcome, in FACE_COMBOS order. */
      cells: { key: string; observed: number; expected: number }[];
      /** The ordered test over 36 left-right outcomes, as the workbook runs it. For comparison only. */
      ordered: { statistic: number; df: number; p: number };
    };

/** The label for a p-value, using the two lines above. */
export function influenceLabel(p: number): InfluenceLabel {
  if (p < INFLUENCE_SIGNAL_P) return 'influence';
  if (p < POSSIBLE_INFLUENCE_P) return 'possible';
  return 'random';
}

/** Tests whether the face pairs are spread evenly, ignoring which die shows which face. */
export function diceInfluence(rolls: readonly FaceComboRoll[]): DiceInfluence {
  const rollCount = rolls.length;
  if (rollCount < MIN_INFLUENCE_ROLLS) {
    return { status: 'too-few-rolls', rollCount, minRolls: MIN_INFLUENCE_ROLLS };
  }

  const observed = faceComboCounts(rolls);
  const probabilities = FACE_COMBOS.map((o) => o.probability);
  const headline = chiSquaredTest(observed, probabilities);

  const ordered = chiSquaredTest(
    orderedFaceComboCounts(rolls),
    Array.from({ length: 36 }, () => 1 / 36),
  );

  return {
    status: 'ok',
    rollCount,
    statistic: headline.statistic,
    df: headline.df,
    p: headline.p,
    label: influenceLabel(headline.p),
    cells: FACE_COMBOS.map((o, i) => ({
      key: o.key,
      observed: observed[i],
      expected: rollCount * o.probability,
    })),
    ordered: { statistic: ordered.statistic, df: ordered.df, p: ordered.p },
  };
}
