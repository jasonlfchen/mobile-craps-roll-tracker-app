/** Inset from each edge so the line and its end dot are never clipped. */
export const SPARKLINE_PADDING = 6;

export type SparklinePoint = { x: number; y: number };

export type SparklinePath = {
  /** SVG path data; empty when there is nothing to draw. */
  d: string;
  /** Every drawn point, in order. */
  points: SparklinePoint[];
  /** The final drawn point, where the end dot goes. */
  last: SparklinePoint | null;
};

/**
 * Projects a series into a width x height box. Scales to the series' own min and max.
 * `null` entries are skipped, not drawn as zero. The x positions use the entry's index,
 * so gaps keep their place on the axis.
 */
export function buildSparklinePath(values: readonly (number | null)[], width: number, height: number): SparklinePath {
  const empty: SparklinePath = { d: '', points: [], last: null };
  if (width <= 0 || height <= 0) return empty;

  const data = values
    .map((value, index) => (value == null ? null : { index, value }))
    .filter((p): p is { index: number; value: number } => p != null);
  if (data.length === 0) return empty;

  const min = Math.min(...data.map((p) => p.value));
  const max = Math.max(...data.map((p) => p.value));
  const span = max - min || 1;
  const xStep = values.length > 1 ? (width - SPARKLINE_PADDING * 2) / (values.length - 1) : 0;
  const innerHeight = height - SPARKLINE_PADDING * 2;

  const points = data.map((p) => ({
    x: SPARKLINE_PADDING + p.index * xStep,
    y: SPARKLINE_PADDING + (1 - (p.value - min) / span) * innerHeight,
  }));

  const d = points
    .map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
    .join(' ');
  return { d, points, last: points[points.length - 1] };
}
