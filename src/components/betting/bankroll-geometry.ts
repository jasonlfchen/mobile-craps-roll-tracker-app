import { CHART_MARGIN, niceTicks } from '@/components/stats/chart-geometry';

export type BankrollGeometry = {
  plot: { x0: number; y0: number; x1: number; y1: number };
  yTicks: { value: number; y: number }[];
  xTicks: { roll: number; x: number }[];
  /** Height of the starting bankroll, drawn as a reference line. */
  startY: number;
  /** SVG path for the bankroll line. */
  d: string;
  last: { x: number; y: number };
};

/**
 * Lays out the bankroll line in a width x height box. The y-axis always includes zero and the
 * starting bankroll. The x-axis is the roll number: the start at the left edge, the last roll at the right.
 */
export function buildBankrollGeometry(series: readonly number[], width: number, height: number): BankrollGeometry {
  const x0 = CHART_MARGIN.left;
  const x1 = width - CHART_MARGIN.right;
  const y0 = CHART_MARGIN.top;
  const y1 = height - CHART_MARGIN.bottom;
  const rolls = series.length - 1;
  const start = series[0] ?? 0;

  const ticks = niceTicks(Math.min(0, ...series), Math.max(start, ...series));
  const low = ticks[0];
  const high = ticks[ticks.length - 1];
  const yOf = (value: number) => y1 - ((value - low) / (high - low)) * (y1 - y0);
  const xOf = (roll: number) => (rolls === 0 ? x0 : x0 + (roll / rolls) * (x1 - x0));

  const points = series.map((value, roll) => ({ x: xOf(roll), y: yOf(value) }));
  const d = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

  return {
    plot: { x0, y0, x1, y1 },
    yTicks: ticks.map((value) => ({ value, y: yOf(value) })),
    xTicks: niceTicks(0, rolls)
      .filter((roll) => Number.isInteger(roll) && roll >= 0 && roll <= rolls)
      .map((roll) => ({ roll, x: xOf(roll) })),
    startY: yOf(start),
    d,
    last: points[points.length - 1],
  };
}
