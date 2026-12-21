/** Settings for the Edge finder. The table, the ideas route and the UI all read these. */

/** Rolls needed before anything is judged: 180 in each half, the dice-influence minimum. */
export const EDGE_MIN_ROLLS = 360;

/** Chance of any false "held up" across everything tested in one run (Bonferroni). */
export const FAMILY_ALPHA = 0.05;

/** Most strategy ideas the model may propose in one run. Counted in the Bonferroni bar up front. */
export const MAX_IDEAS = 3;
