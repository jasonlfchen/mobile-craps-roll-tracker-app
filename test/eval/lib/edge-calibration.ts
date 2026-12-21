/**
 * Statistics for the Edge finder calibration run: fresh dice every run, so the false-alarm and
 * detection rates are measured, not taken from a few fixed seeds. Pure functions; the run is
 * test/eval/edge-calibration.eval.ts.
 */
import type { SimRoll } from '@/domain/bets/simulate';
import { buildEdgeTable } from '@/domain/coach/edge/edge-table';
import { buildPressVariants } from '@/domain/coach/edge/press-variants';

import { percentile } from './eval-scoring';

/** The design's false-alarm rate: the Bonferroni family alpha. */
export const FALSE_ALARM_LIMIT = 0.05;
const Z95 = 1.96;

export type Interval = { estimate: number; low: number; high: number };

/** A share with its 95% Wilson interval, which stays inside 0 to 1 and behaves near 0. */
export function wilson(successes: number, n: number): Interval {
  if (n === 0) return { estimate: 0, low: 0, high: 1 };
  const p = successes / n;
  const z2 = Z95 * Z95;
  const centre = (p + z2 / (2 * n)) / (1 + z2 / n);
  const half = (Z95 * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / (1 + z2 / n);
  return { estimate: p, low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
}

/** A mean with a normal 95% interval. Fine for the hundreds of sessions a run uses. */
export function meanInterval(values: readonly number[]): Interval {
  const n = values.length;
  if (n === 0) return { estimate: 0, low: 0, high: 0 };
  const mean = values.reduce((a, b) => a + b, 0) / n;
  if (n === 1) return { estimate: mean, low: mean, high: mean };
  const variance = values.reduce((a, v) => a + (v - mean) ** 2, 0) / (n - 1);
  const half = Z95 * Math.sqrt(variance / n);
  return { estimate: mean, low: mean - half, high: mean + half };
}

export type SessionResult = {
  /** Any bet in the edge table held up. */
  anyHeld: boolean;
  /** Place 6 or Place 8 held up: what dice with fewer 7s should show. */
  place68Held: boolean;
  /** Held-out profit of the best first-half press, minus the same bet flat. Null without a press report. */
  pressGain: number | null;
  ms: number;
};

/** Runs the edge table and the press variants on one session, as the app does at a $25 table. */
export function runSession(rolls: readonly SimRoll[], tableMinimum: number): SessionResult {
  const start = performance.now();
  const table = buildEdgeTable(rolls, { tableMinimum });
  const press = buildPressVariants(rolls, tableMinimum);
  const ms = performance.now() - start;
  const rows = table.status === 'ok' ? table.rows : [];
  const held = (id: string) => rows.some((row) => row.id === id && row.verdict === 'held-up');
  const top = press?.rows[0];
  return {
    anyHeld: rows.some((row) => row.verdict === 'held-up'),
    place68Held: held('place-6') || held('place-8'),
    pressGain: top ? top.heldOut.profit - top.flatHeldOut.profit : null,
    ms,
  };
}

export type KindSummary = {
  kind: string;
  sessions: number;
  anyHeld: Interval;
  place68Held: Interval;
  /** Share of sessions where the best first-half press beat flat on the held-out half. */
  pressBeatsFlat: Interval;
  /** Mean held-out dollars the best first-half press made over flat. */
  pressGain: Interval;
  medianMs: number;
};

export function summarize(kind: string, results: readonly SessionResult[]): KindSummary {
  const n = results.length;
  const gains = results.flatMap((r) => (r.pressGain === null ? [] : [r.pressGain]));
  return {
    kind,
    sessions: n,
    anyHeld: wilson(results.filter((r) => r.anyHeld).length, n),
    place68Held: wilson(results.filter((r) => r.place68Held).length, n),
    pressBeatsFlat: wilson(gains.filter((g) => g > 0).length, gains.length),
    pressGain: meanInterval(gains),
    medianMs:
      n === 0
        ? 0
        : percentile(
            results.map((r) => r.ms),
            50,
          ),
  };
}

/**
 * Why a run fails, or an empty list. On fair dice, the false-alarm rate must not be clearly above its
 * 5% design, and pressing must not look like an edge. On dice with fewer 7s, Place 6 or 8 must be
 * caught at least `detectionFloor` of the time, once a floor has been set from a real run.
 */
export function calibrationFailures(
  fair: KindSummary,
  fewerSevens: KindSummary,
  detectionFloor: number | null,
): string[] {
  const failures: string[] = [];
  if (fair.anyHeld.low > FALSE_ALARM_LIMIT) {
    failures.push(
      `fair dice: a bet held up in ${pct(fair.anyHeld.estimate)} of sessions (95% interval from ${pct(fair.anyHeld.low)}), above the ${pct(FALSE_ALARM_LIMIT)} design`,
    );
  }
  if (fair.pressGain.low > 0) {
    failures.push(
      `fair dice: the best first-half press beat flat by $${fair.pressGain.estimate.toFixed(0)} a session on the held-out half (95% interval from $${fair.pressGain.low.toFixed(0)}), which fair dice cannot give`,
    );
  }
  if (detectionFloor !== null && fewerSevens.place68Held.estimate < detectionFloor) {
    failures.push(
      `fewer 7s: Place 6 or 8 held up in ${pct(fewerSevens.place68Held.estimate)} of sessions, below the ${pct(detectionFloor)} floor`,
    );
  }
  return failures;
}

export const pct = (value: number) => `${(value * 100).toFixed(1)}%`;

/** One printable line per kind. */
export function summaryLine(s: KindSummary): string {
  const range = (i: Interval) => `${pct(i.estimate)} (${pct(i.low)} to ${pct(i.high)})`;
  return (
    `${s.kind.padEnd(14)} n=${s.sessions}  any held up ${range(s.anyHeld)}  Place 6/8 held up ${range(s.place68Held)}  ` +
    `press beat flat ${range(s.pressBeatsFlat)}  press gain $${s.pressGain.estimate.toFixed(0)} ` +
    `($${s.pressGain.low.toFixed(0)} to $${s.pressGain.high.toFixed(0)})  ${s.medianMs.toFixed(0)} ms/session`
  );
}
