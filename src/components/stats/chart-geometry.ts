/** Space reserved around the plot for axis labels. */
export const CHART_MARGIN = { left: 40, right: 12, top: 10, bottom: 24 } as const;

export type Point = { x: number; y: number };
export type Tick = { value: number; y: number };
export type RollTick = { roll: number; x: number };

export type ChartGeometry = {
  /** The plot rectangle, inside the margins. */
  plot: { x0: number; y0: number; x1: number; y1: number };
  /** Horizontal grid lines and y-axis labels, top to bottom. */
  yTicks: Tick[];
  /** x-axis labels at whole roll numbers. */
  xTicks: RollTick[];
  /** Vertical position of the probable line. */
  probableY: number;
  /** Top and bottom of the shaded probable ± tolerance band. */
  bandTopY: number;
  bandBottomY: number;
  /** Every drawn point, in roll order. `null` entries are skipped, not drawn as zero. */
  points: Point[];
  /** SVG path data for the line; empty when there is nothing to draw. */
  d: string;
  /** The last drawn point, where the end dot goes. */
  last: Point | null;
};

/** A step of 1, 2 or 5 (times a power of ten) that gives about `maxTicks` ticks over `range`. */
function niceStep(range: number, maxTicks: number): number {
  const raw = range / Math.max(1, maxTicks - 1);
  const magnitude = Math.pow(10, Math.floor(Math.log10(raw)));
  const normalized = raw / magnitude;
  const factor = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return factor * magnitude;
}

/** Tidy tick values covering [min, max], such as 0, 2, 4, 6. The result is at most about maxTicks + 2 long. */
export function niceTicks(min: number, max: number, maxTicks = 5): number[] {
  const hi = max > min ? max : min + 1;
  const step = niceStep(hi - min, maxTicks);
  const start = Math.floor(min / step) * step;
  const end = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let k = 0; ; k++) {
    // toPrecision trims floating point noise such as 0.30000000000000004.
    const value = Number((start + k * step).toPrecision(12));
    ticks.push(value);
    if (value >= end) break;
  }
  return ticks;
}

/**
 * Lays out the Running SRR chart inside a width x height box. The y-axis always includes the
 * probable ± tolerance band, so the distance from the probable stays visible. The x-axis is the
 * roll number, with the first roll at the left edge and the last at the right.
 */
export function buildChartGeometry(
  values: readonly (number | null)[],
  width: number,
  height: number,
  probable: number,
  tolerance: number,
): ChartGeometry {
  const x0 = CHART_MARGIN.left;
  const x1 = width - CHART_MARGIN.right;
  const y0 = CHART_MARGIN.top;
  const y1 = height - CHART_MARGIN.bottom;
  const plot = { x0, y0, x1, y1 };
  const empty: ChartGeometry = {
    plot,
    yTicks: [],
    xTicks: [],
    probableY: y1,
    bandTopY: y1,
    bandBottomY: y1,
    points: [],
    d: '',
    last: null,
  };
  if (width <= 0 || height <= 0 || x1 <= x0 || y1 <= y0) return empty;

  const data = values
    .map((value, index) => (value == null ? null : { index, value }))
    .filter((p): p is { index: number; value: number } => p != null);

  const dataMin = data.length ? Math.min(...data.map((p) => p.value)) : probable;
  const dataMax = data.length ? Math.max(...data.map((p) => p.value)) : probable;
  const ticks = niceTicks(Math.min(dataMin, probable - tolerance), Math.max(dataMax, probable + tolerance));
  const yLo = ticks[0];
  const yHi = ticks[ticks.length - 1];
  const yOf = (value: number) => y1 - ((value - yLo) / (yHi - yLo)) * (y1 - y0);

  const rolls = values.length;
  const xOf = (index: number) => (rolls > 1 ? x0 + (index / (rolls - 1)) * (x1 - x0) : x0);

  // Whole-number roll steps, so the x-axis never shows 2.5 rolls.
  const xStep = Math.max(1, Math.round(niceStep(rolls, 5)));
  const xTicks: RollTick[] = [];
  if (rolls > 1) {
    for (let roll = xStep; roll <= rolls; roll += xStep) {
      xTicks.push({ roll, x: xOf(roll - 1) });
    }
  }

  const points = data.map((p) => ({ x: xOf(p.index), y: yOf(p.value) }));
  const d = points
    .map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
    .join(' ');

  return {
    plot,
    yTicks: ticks.map((value) => ({ value, y: yOf(value) })),
    xTicks,
    probableY: yOf(probable),
    bandTopY: yOf(probable + tolerance),
    bandBottomY: yOf(probable - tolerance),
    points,
    d,
    last: points.length ? points[points.length - 1] : null,
  };
}
