import { type DiceInfluence, type InfluenceLabel, MIN_INFLUENCE_ROLLS } from '@/domain/dice-influence';

/** The words shown for each label. */
export function influenceLabelText(label: InfluenceLabel): string {
  if (label === 'influence') return 'Influence signal';
  if (label === 'possible') return 'Possible influence';
  return 'Consistent with random';
}

/** The first line of the section: the headline p-value and its label, or why the test was not run. */
export function influenceHeadline(result: DiceInfluence): string {
  if (result.status === 'too-few-rolls') {
    return `Needs ${MIN_INFLUENCE_ROLLS} rolls. This session has ${result.rollCount}.`;
  }
  return `p = ${result.p.toFixed(3)}, ${influenceLabelText(result.label).toLowerCase()}`;
}

/**
 * Says what the test can and cannot show. Shown under every result, so a flag is not read as proof of
 * a cause, and so the one-in-twenty chance of a false flag is stated.
 */
export const INFLUENCE_CAVEAT =
  'This tests whether the face pairs are spread evenly, not what caused it. A biased die and a shooter who influences the faces both leave uneven counts. Even with fair dice, about 1 session in 20 would show a p below .05 by chance.';

/** Spoken label for one row: the pair, how many times it came up, and how many were expected. */
export function influenceCellLabel(cell: { key: string; observed: number; expected: number }): string {
  return `${cell.key.replace('-', ' and ')}, tossed ${cell.observed}, expected ${cell.expected.toFixed(1)}`;
}
