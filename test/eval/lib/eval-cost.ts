/**
 * Spend guard for the live recap eval. Prices are USD per million tokens, from the Anthropic pricing
 * page (checked 2026-12-19). The recap, ideas and chat requests cache their fixed prompts, so a call's
 * input can include cache writes (1.25x the input price, 5-minute TTL) and reads (0.1x).
 */
export const PRICES_PER_MTOK: Readonly<Record<string, { input: number; output: number }>> = {
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
  'claude-opus-5-5': { input: 4, output: 20 },
};

export const CACHE_WRITE_MULTIPLIER = 1.25;
export const CACHE_READ_MULTIPLIER = 0.1;

export type Usage = {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
};

/** Cost of one call, from the response's own token counts. Throws for a model without a price. */
export function costUsd(model: string, usage: Usage): number {
  const price = PRICES_PER_MTOK[model];
  if (!price) throw new Error(`no price for model ${model}`);
  const written = usage.cache_creation_input_tokens ?? 0;
  const read = usage.cache_read_input_tokens ?? 0;
  const input =
    usage.input_tokens * price.input +
    written * price.input * CACHE_WRITE_MULTIPLIER +
    read * price.input * CACHE_READ_MULTIPLIER;
  return (input + usage.output_tokens * price.output) / 1_000_000;
}

/**
 * A deliberately high token count for a string. English is about four characters to a token, so
 * counting two per token over-estimates, which is the safe direction for a spend limit.
 */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 2);
}

/**
 * Upper bound on the cost of one call, before it is made: the input as estimated, and the full output
 * cap. With `cached`, the whole input is priced as a cache write, the most a cached request can cost.
 */
export function callUsdAtMost(
  model: string,
  inputText: string,
  maxOutputTokens: number,
  { cached = false }: { cached?: boolean } = {},
): number {
  const tokens = estimateTokens(inputText);
  return costUsd(
    model,
    cached
      ? { input_tokens: 0, cache_creation_input_tokens: tokens, output_tokens: maxOutputTokens }
      : { input_tokens: tokens, output_tokens: maxOutputTokens },
  );
}

/** The narration is capped by the recap's output limit. About five characters a token is a generous ceiling. */
export const MAX_NARRATION_CHARS = 2_000;

export class BudgetExceeded extends Error {}

/** Running spend against a limit. A call is only made after `require` passes for its worst case. */
export class Budget {
  spentUsd = 0;

  constructor(readonly limitUsd: number) {
    if (!(limitUsd > 0)) throw new Error(`budget must be a positive number of dollars (got ${limitUsd})`);
  }

  /** Throws before a call whose worst case would take the total over the limit. */
  require(worstUsd: number): void {
    if (this.spentUsd + worstUsd > this.limitUsd) {
      throw new BudgetExceeded(
        `the next call could take spend past $${this.limitUsd.toFixed(2)}: spent $${this.spentUsd.toFixed(4)}, next call up to $${worstUsd.toFixed(4)}`,
      );
    }
  }

  record(usd: number): void {
    this.spentUsd += usd;
  }
}
