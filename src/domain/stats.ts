/** Totals (left + right) of each roll, in the order they were rolled. */
export type RollTotals = readonly number[];

/** Box numbers counted in BSR, matching TossStats!D25 (4, 5, 6, 8, 9, 10). */
export const BOX_NUMBERS: readonly number[] = [4, 5, 6, 8, 9, 10];

export const BLOCK_SIZE = 36;

/** Probable SRR and BSR from the BoneTracker sheet, Roll Data!Z4 and Z6 (36 ÷ 6 and 24 ÷ 6). */
export const PROBABLE_SRR = 6;
export const PROBABLE_BSR = 4;

/** An actual ratio must be at least this far above or below the probable to change color. */
export const PROBABLE_TOLERANCE = 0.5;

/** With no seven yet, a session counts as above the probable once it reaches this many rolls. */
export const ABOVE_WITHOUT_SEVEN_ROLLS = 7;

export type ProbableStatus = 'above' | 'below' | 'on-par';

/**
 * Compares an actual SRR or BSR with its probable value. Higher is treated as good.
 * `actual` is null until a seven is rolled; then the status depends only on `rollCount`.
 */
export function compareToProbable(actual: number | null, probable: number, rollCount: number): ProbableStatus {
  if (actual == null) {
    return rollCount >= ABOVE_WITHOUT_SEVEN_ROLLS ? 'above' : 'on-par';
  }
  // Small epsilon so a gap of exactly the tolerance is not lost to float rounding.
  const epsilon = 1e-9;
  if (actual - probable >= PROBABLE_TOLERANCE - epsilon) return 'above';
  if (probable - actual >= PROBABLE_TOLERANCE - epsilon) return 'below';
  return 'on-par';
}

export type RollStats = {
  rollCount: number;
  sevenCount: number;
  boxCount: number;
  /** Sevens-to-rolls ratio: rolls / sevens. Null until a seven is rolled. */
  srr: number | null;
  /** Box-number-to-sevens ratio: box-number rolls / sevens. Null until a seven is rolled. */
  bsr: number | null;
  /** Rolls left until the next 36-roll block completes (sheet Roll Data!X1). */
  rollsToNextBlock: number;
};

export function computeRollStats(totals: RollTotals): RollStats {
  const rollCount = totals.length;
  let sevenCount = 0;
  let boxCount = 0;
  for (const total of totals) {
    if (total === 7) sevenCount++;
    if (BOX_NUMBERS.includes(total)) boxCount++;
  }
  return {
    rollCount,
    sevenCount,
    boxCount,
    srr: sevenCount > 0 ? rollCount / sevenCount : null,
    bsr: sevenCount > 0 ? boxCount / sevenCount : null,
    rollsToNextBlock: rollsToNextBlock(rollCount),
  };
}

export function rollsToNextBlock(rollCount: number): number {
  const nextBlockEnd = (Math.floor(rollCount / BLOCK_SIZE) + 1) * BLOCK_SIZE;
  return nextBlockEnd - rollCount;
}

/** Running SRR after each roll; null entries while no seven has appeared yet. Feeds the Running SRR chart. */
export function runningSrr(totals: RollTotals): (number | null)[] {
  const series: (number | null)[] = [];
  let rolls = 0;
  let sevens = 0;
  for (const total of totals) {
    rolls++;
    if (total === 7) sevens++;
    series.push(sevens > 0 ? rolls / sevens : null);
  }
  return series;
}
