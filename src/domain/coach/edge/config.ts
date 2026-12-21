/** Settings for the Edge finder. The table, the ideas route and the UI all read these. */

/** The Edge finder plays every bet and idea at this table minimum. */
export const EDGE_TABLE_MINIMUM = 25;

/** Each idea is replayed from this bankroll, to report its ending balance and profit. */
export const REPLAY_BANKROLL = 2_000;

/** Rolls needed before anything is judged: 180 in each half, the dice-influence minimum. */
export const EDGE_MIN_ROLLS = 360;

/** Chance of any false "held up" across everything tested in one run (Bonferroni). */
export const FAMILY_ALPHA = 0.05;

/** Most strategy ideas the model may propose in one run. Counted in the Bonferroni bar up front. */
export const MAX_IDEAS = 3;

/** The ideas model. Same family and settings as the recap and chat, for the same reasons. */
export const IDEAS_MODEL = 'claude-haiku-5-5';
/** Three strategies in JSON plus rationales fit well under this. */
export const IDEAS_MAX_TOKENS = 2_000;
export const IDEAS_EFFORT = 'medium' as const;
// Thinking is off, as for the recap and chat: Haiku 5.5 spent small budgets thinking and returned nothing.
export const IDEAS_THINKING = { type: 'disabled' } as const;
