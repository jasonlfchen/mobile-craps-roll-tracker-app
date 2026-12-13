import { compareToProbable } from '@/domain/stats';

type RunningSrrLabelInput = {
  /** The latest SRR, or null while no seven has been rolled. */
  latest: number | null;
  rollCount: number;
  probable: number;
};

/**
 * Spoken label for the whole chart, so a screen reader gets the result in one item:
 * "Running SRR chart. Latest SRR 5.46 after 142 rolls, below the probable 6.00."
 */
export function runningSrrLabel({ latest, rollCount, probable }: RunningSrrLabelInput): string {
  const rolls = rollCount === 1 ? '1 roll' : `${rollCount} rolls`;
  if (rollCount === 0) return 'Running SRR chart. No rolls yet.';
  if (latest == null) return `Running SRR chart. No seven yet after ${rolls}.`;

  const status = compareToProbable(latest, probable, rollCount);
  const relation = status === 'above' ? 'above' : status === 'below' ? 'below' : 'close to';
  return `Running SRR chart. Latest SRR ${latest.toFixed(2)} after ${rolls}, ${relation} the probable ${probable.toFixed(2)}.`;
}
