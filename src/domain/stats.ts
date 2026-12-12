/** Totals (left + right) of each roll, in the order they were rolled. */
export type RollTotals = readonly number[];

/** Box numbers counted in BSR, matching TossStats!D25 (4, 5, 6, 8, 9, 10). */
export const BOX_NUMBERS: readonly number[] = [4, 5, 6, 8, 9, 10];

export const BLOCK_SIZE = 36;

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

/** Running SRR after each roll; null entries while no seven has appeared yet. Feeds the sparkline. */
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
