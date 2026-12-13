import { CHART_MARGIN, buildChartGeometry, niceTicks } from './chart-geometry';

const PROBABLE = 6;
const TOLERANCE = 0.5;
const HEIGHT = 200;
const WIDTHS = [250, 296, 320, 411];

const SERIES: Record<string, (number | null)[]> = {
  rising: [4, 4.5, 5, 5.5, 6, 6.5],
  falling: [9, 8, 7, 6, 5, 4],
  flat: [6, 6, 6, 6],
  'leading nulls': [null, null, 4, 5, null, 6],
  'far above the probable': [null, 40],
  'long session': Array.from({ length: 300 }, (_, i) => 5 + Math.sin(i / 20) * 0.8),
};

describe('niceTicks', () => {
  test('0 to 6 gives 0, 2, 4, 6', () => {
    expect(niceTicks(0, 6, 5)).toEqual([0, 2, 4, 6]);
  });

  test('ticks cover the whole range and stay in order', () => {
    for (const [min, max] of [
      [5.2, 6.8],
      [0, 40],
      [4.7, 5.3],
    ]) {
      const ticks = niceTicks(min, max, 5);
      expect(ticks[0]).toBeLessThanOrEqual(min);
      expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(max);
      expect([...ticks].sort((a, b) => a - b)).toEqual(ticks);
    }
  });

  test('has a handful of ticks, never many', () => {
    expect(niceTicks(0, 1000, 5).length).toBeLessThanOrEqual(7);
    expect(niceTicks(4.9, 5.1, 5).length).toBeLessThanOrEqual(7);
  });
});

describe('buildChartGeometry', () => {
  test('the y-axis includes the probable band, even when the data is far from it', () => {
    const geo = buildChartGeometry([5.4, 5.5], 300, HEIGHT, PROBABLE, TOLERANCE);
    const top = geo.yTicks[geo.yTicks.length - 1].value;
    const bottom = geo.yTicks[0].value;
    expect(top).toBeGreaterThanOrEqual(PROBABLE + TOLERANCE);
    expect(bottom).toBeLessThanOrEqual(PROBABLE - TOLERANCE);
  });

  test('the y-axis grows to include data outside the band', () => {
    const geo = buildChartGeometry([null, 40], 300, HEIGHT, PROBABLE, TOLERANCE);
    expect(geo.yTicks[geo.yTicks.length - 1].value).toBeGreaterThanOrEqual(40);
  });

  test('the probable line sits inside the band, and the band is centred on it', () => {
    const geo = buildChartGeometry([4, 5, 6, 7, 8], 300, HEIGHT, PROBABLE, TOLERANCE);
    expect(geo.bandTopY).toBeLessThan(geo.probableY);
    expect(geo.bandBottomY).toBeGreaterThan(geo.probableY);
    expect(geo.probableY - geo.bandTopY).toBeCloseTo(geo.bandBottomY - geo.probableY, 6);
  });

  for (const width of WIDTHS) {
    for (const [name, values] of Object.entries(SERIES)) {
      test(`${name} at width ${width}: every point, tick and reference line stays in the plot`, () => {
        const geo = buildChartGeometry(values, width, HEIGHT, PROBABLE, TOLERANCE);
        const { x0, y0, x1, y1 } = geo.plot;
        for (const p of geo.points) {
          expect(p.x).toBeGreaterThanOrEqual(x0 - 1e-6);
          expect(p.x).toBeLessThanOrEqual(x1 + 1e-6);
          expect(p.y).toBeGreaterThanOrEqual(y0 - 1e-6);
          expect(p.y).toBeLessThanOrEqual(y1 + 1e-6);
        }
        for (const t of geo.yTicks) {
          expect(t.y).toBeGreaterThanOrEqual(y0 - 1e-6);
          expect(t.y).toBeLessThanOrEqual(y1 + 1e-6);
        }
        expect(geo.probableY).toBeGreaterThanOrEqual(y0 - 1e-6);
        expect(geo.probableY).toBeLessThanOrEqual(y1 + 1e-6);
        expect(x1).toBeLessThanOrEqual(width);
      });
    }
  }

  test('the last point sits at the right edge when the final roll has data', () => {
    const geo = buildChartGeometry([4, 5, 6], 300, HEIGHT, PROBABLE, TOLERANCE);
    expect(geo.last?.x).toBeCloseTo(geo.plot.x1, 6);
  });

  test('x-axis labels are whole roll numbers inside the rolled range', () => {
    const values = Array.from({ length: 142 }, () => 5);
    const geo = buildChartGeometry(values, 300, HEIGHT, PROBABLE, TOLERANCE);
    expect(geo.xTicks.length).toBeGreaterThan(0);
    for (const t of geo.xTicks) {
      expect(Number.isInteger(t.roll)).toBe(true);
      expect(t.roll).toBeGreaterThanOrEqual(1);
      expect(t.roll).toBeLessThanOrEqual(142);
    }
  });

  test('null entries are skipped, not drawn as zero', () => {
    const geo = buildChartGeometry([null, 4, null, 8], 300, HEIGHT, PROBABLE, TOLERANCE);
    expect(geo.points).toHaveLength(2);
  });

  test('a single point draws no line segments, and a flat series does not divide by zero', () => {
    const single = buildChartGeometry([5], 300, HEIGHT, PROBABLE, TOLERANCE);
    expect(single.points).toHaveLength(1);
    expect(single.d).not.toContain('L');
    const flat = buildChartGeometry([6, 6, 6], 300, HEIGHT, PROBABLE, TOLERANCE);
    expect(flat.points.every((p) => Number.isFinite(p.y))).toBe(true);
  });

  test('an empty or all-null series draws no line, but still has its axes and band', () => {
    const geo = buildChartGeometry([null, null], 300, HEIGHT, PROBABLE, TOLERANCE);
    expect(geo.d).toBe('');
    expect(geo.last).toBeNull();
    expect(geo.yTicks.length).toBeGreaterThan(0);
  });

  test('a zero or tiny width draws nothing', () => {
    expect(buildChartGeometry([1, 2, 3], 0, HEIGHT, PROBABLE, TOLERANCE).d).toBe('');
    expect(buildChartGeometry([1, 2, 3], CHART_MARGIN.left, HEIGHT, PROBABLE, TOLERANCE).points).toEqual([]);
  });
});
