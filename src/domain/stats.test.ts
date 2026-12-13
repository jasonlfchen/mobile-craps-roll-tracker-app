import { BONETRACKER_STATS, BONETRACKER_TOTALS } from './__fixtures__/bonetracker-rolls';
import { compareToProbable, computeRollStats, PROBABLE_BSR, PROBABLE_SRR, rollsToNextBlock, runningSrr } from './stats';

describe('computeRollStats against the BoneTracker sheet', () => {
  const stats = computeRollStats(BONETRACKER_TOTALS);

  test('counts rolls, sevens and box numbers', () => {
    expect(stats.rollCount).toBe(BONETRACKER_STATS.rollCount);
    expect(stats.sevenCount).toBe(BONETRACKER_STATS.sevenCount);
    expect(stats.boxCount).toBe(BONETRACKER_STATS.boxCount);
  });

  test('SRR matches TossStats!F21', () => {
    expect(stats.srr).toBeCloseTo(5.4615384615384617, 12);
  });

  test('BSR matches TossStats!D25 / D15', () => {
    expect(stats.bsr).toBeCloseTo(3.3846153846153846, 12);
  });

  test('rollsToNextBlock matches Roll Data!W1 (142 rolls, next block at 144)', () => {
    expect(stats.rollsToNextBlock).toBe(2);
  });
});

describe('computeRollStats edge cases', () => {
  test('empty session has no sevens, so ratios are null', () => {
    expect(computeRollStats([])).toEqual({
      rollCount: 0,
      sevenCount: 0,
      boxCount: 0,
      srr: null,
      bsr: null,
      rollsToNextBlock: 36,
    });
  });

  test('no sevens gives null ratios but still counts box numbers', () => {
    const stats = computeRollStats([4, 5, 6]);
    expect(stats).toMatchObject({ rollCount: 3, sevenCount: 0, boxCount: 3, srr: null, bsr: null });
  });

  test('a session with sevens computes SRR and BSR', () => {
    // 4 rolls, 2 sevens, 1 box number (4).
    expect(computeRollStats([7, 4, 7, 12])).toMatchObject({ srr: 2, bsr: 0.5 });
  });
});

describe('rollsToNextBlock (36-roll blocks)', () => {
  test.each([
    [0, 36],
    [1, 35],
    [35, 1],
    [36, 36],
    [37, 35],
    [142, 2],
  ])('after %i rolls, %i rolls remain in the block', (rollCount, remaining) => {
    expect(rollsToNextBlock(rollCount)).toBe(remaining);
  });
});

describe('runningSrr', () => {
  test('is null until the first seven, then rolls / sevens', () => {
    // 4, 5, 7, 8, 7
    expect(runningSrr([4, 5, 7, 8, 7])).toEqual([null, null, 3, 4, 2.5]);
  });

  test('has one entry per roll', () => {
    expect(runningSrr(BONETRACKER_TOTALS)).toHaveLength(BONETRACKER_TOTALS.length);
  });

  test('its final value equals the session SRR', () => {
    const series = runningSrr(BONETRACKER_TOTALS);
    expect(series[series.length - 1]).toBeCloseTo(computeRollStats(BONETRACKER_TOTALS).srr as number, 12);
  });

  test('is empty for no rolls', () => {
    expect(runningSrr([])).toEqual([]);
  });
});

describe('compareToProbable', () => {
  test('exactly 0.5 below the probable is below', () => {
    expect(compareToProbable(5.5, 6, 100)).toBe('below');
  });

  test('exactly 0.5 above the probable is above', () => {
    expect(compareToProbable(6.5, 6, 100)).toBe('above');
  });

  test('a gap under 0.5 keeps the color unchanged (on-par)', () => {
    expect(compareToProbable(5.51, 6, 100)).toBe('on-par');
    expect(compareToProbable(6.49, 6, 100)).toBe('on-par');
    expect(compareToProbable(6, 6, 100)).toBe('on-par');
  });

  test('with no seven yet, on-par until 7 rolls, then above', () => {
    expect(compareToProbable(null, PROBABLE_SRR, 6)).toBe('on-par');
    expect(compareToProbable(null, PROBABLE_SRR, 7)).toBe('above');
    expect(compareToProbable(null, PROBABLE_BSR, 20)).toBe('above');
  });

  test('BoneTracker SRR (5.46) is below the probable 6', () => {
    expect(compareToProbable(computeRollStats(BONETRACKER_TOTALS).srr, PROBABLE_SRR, BONETRACKER_TOTALS.length)).toBe(
      'below',
    );
  });

  test('BoneTracker BSR (3.38) is below the probable 4', () => {
    expect(compareToProbable(computeRollStats(BONETRACKER_TOTALS).bsr, PROBABLE_BSR, BONETRACKER_TOTALS.length)).toBe(
      'below',
    );
  });
});
