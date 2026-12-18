/** Settings for the recap model. The route and the eval both read these, so they cannot drift apart. */
export const RECAP_MODEL = 'claude-haiku-5-5';
export const RECAP_MAX_TOKENS = 400;
export const RECAP_EFFORT = 'medium' as const;
// Thinking is off: on by default, Haiku 5.5 spent the whole 400-token budget thinking and returned no text.
export const RECAP_THINKING = { type: 'disabled' } as const;
