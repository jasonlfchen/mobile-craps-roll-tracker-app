/** Settings for the chat model and its limits. The route, the loop and the eval all read these. */
export const CHAT_MODEL = 'claude-haiku-5-5';
export const CHAT_MAX_TOKENS = 1_024;
export const CHAT_EFFORT = 'medium' as const;
// Thinking is off, as for the recap: Haiku 5.5 spent a small token budget thinking and returned no text.
export const CHAT_THINKING = { type: 'disabled' } as const;

/** Chat history kept per request, counting both sides. Roughly this many messages is about 6 exchanges. */
export const MAX_CHAT_MESSAGES = 12;
/** Characters allowed in one message from the player. */
export const MAX_MESSAGE_CHARS = 1_000;
/** Model calls allowed in one request. Each call can ask for tools. */
export const MAX_MODEL_STEPS = 6;
/** Tool calls allowed in one request, across all steps. */
export const MAX_TOOL_CALLS = 8;
/** Rolls in the session the player shares. Larger sessions are rejected as implausible. */
export const MAX_SESSION_ROLLS = 5_000;
/** Upper bound on the request body, in characters. */
export const MAX_CHAT_BODY_CHARS = 200_000;
/** Longest strategy JSON a tool accepts, in characters. */
export const MAX_STRATEGY_JSON_CHARS = 4_000;
/** Strategies compared in one call. */
export const MAX_COMPARED = 4;

/** Fixed simulation settings, so a repeated tool call gives the same numbers. */
export const EVAL_SEED = 20260101;
export const EVAL_SESSIONS = 200;
export const EVAL_ROLLS_PER_SESSION = 500;
/** Bankroll for risk of ruin. Stated in every result. */
export const EVAL_BANKROLL = 500;
