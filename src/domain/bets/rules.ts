/**
 * Which totals mean what on the come-out and while a point is on. Every table rule reads from a
 * TableRules object, never from literal totals, so crapless craps is a second object, not a rewrite.
 * A 7 always ends a point (seven-out), in every variant.
 */
export type TableRules = {
  /** Come-out totals that win the Pass line immediately (and lose Don't Pass). */
  readonly naturals: readonly number[];
  /** Come-out totals that lose the Pass line immediately (and win Don't Pass). */
  readonly craps: readonly number[];
  /** Totals that establish a point when rolled on the come-out. */
  readonly points: readonly number[];
  /** Come-out totals that push Don't Pass (no result). */
  readonly comeOutPushes: readonly number[];
};

export const SEVEN = 7;

export const STANDARD_RULES: TableRules = {
  naturals: [7, 11],
  craps: [2, 3, 12],
  points: [4, 5, 6, 8, 9, 10],
  comeOutPushes: [12],
};
