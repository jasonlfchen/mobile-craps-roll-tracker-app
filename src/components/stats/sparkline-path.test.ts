import { BONETRACKER_TOTALS } from '@/domain/__fixtures__/bonetracker-rolls';
import { runningSrr } from '@/domain/stats';

import { buildSparklinePath, SPARKLINE_PADDING } from './sparkline-path';

const HEIGHT = 96;
const WIDTHS = [250, 296, 320, 411];

const SERIES: Record<string, (number | null)[]> = {
  rising: [1, 2, 3, 4, 5],
  falling: [5, 4, 3, 2, 1],
  flat: [3, 3, 3, 3],
  'leading nulls': [null, null, 4, 5, null, 6],
  'running SRR (BoneTracker)': runningSrr(BONETRACKER_TOTALS),
};

describe('buildSparklinePath keeps every point inside the box', () => {
  for (const width of WIDTHS) {
    for (const [name, values] of Object.entries(SERIES)) {
      test(`${name} at width ${width}`, () => {
        const { points } = buildSparklinePath(values, width, HEIGHT);
        expect(points.length).toBeGreaterThan(0);
        for (const p of points) {
          expect(p.x).toBeGreaterThanOrEqual(SPARKLINE_PADDING);
          expect(p.x).toBeLessThanOrEqual(width - SPARKLINE_PADDING);
          expect(p.y).toBeGreaterThanOrEqual(SPARKLINE_PADDING);
          expect(p.y).toBeLessThanOrEqual(HEIGHT - SPARKLINE_PADDING);
        }
      });
    }
  }
});

describe('buildSparklinePath', () => {
  test('the last point sits on the right-hand edge when the final entry has data', () => {
    const { last } = buildSparklinePath([1, 2, 3], 300, HEIGHT);
    expect(last?.x).toBeCloseTo(300 - SPARKLINE_PADDING, 6);
  });

  test('null entries are skipped, not drawn as zero', () => {
    const { points } = buildSparklinePath([null, 4, null, 8], 300, HEIGHT);
    expect(points).toHaveLength(2);
    // The lowest value (4) sits at the bottom of the box, the highest (8) at the top.
    expect(points[0].y).toBeCloseTo(HEIGHT - SPARKLINE_PADDING, 6);
    expect(points[1].y).toBeCloseTo(SPARKLINE_PADDING, 6);
  });

  test('a flat series does not divide by zero', () => {
    const { points, d } = buildSparklinePath([3, 3, 3], 300, HEIGHT);
    expect(points.every((p) => Number.isFinite(p.y))).toBe(true);
    expect(d.startsWith('M')).toBe(true);
  });

  test('a single point is drawn, with no line segments', () => {
    const { points, d } = buildSparklinePath([5], 300, HEIGHT);
    expect(points).toHaveLength(1);
    expect(d).not.toContain('L');
  });

  test('an empty or all-null series draws nothing', () => {
    expect(buildSparklinePath([], 300, HEIGHT)).toEqual({ d: '', points: [], last: null });
    expect(buildSparklinePath([null, null], 300, HEIGHT)).toEqual({ d: '', points: [], last: null });
  });

  test('a zero width draws nothing', () => {
    expect(buildSparklinePath([1, 2, 3], 0, HEIGHT)).toEqual({ d: '', points: [], last: null });
  });
});
