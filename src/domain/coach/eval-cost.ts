/**
 * Spend guard for the live recap eval. Prices are USD per million tokens, from the Anthropic pricing
 * page (checked 2026-12-19). The eval uses no prompt caching, so only input and output tokens count.
 */
export const PRICES_PER_MTOK: Readonly<Record<string, { input: number; output: number }>> = {
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
  'claude-opus-5-5': { input: 4, output: 20 },
};

export type Usage = { input_tokens: number; output_tokens: number };

/** Cost of one call, from the response's own token counts. Throws for a model without a price. */
export function costUsd(model: string, usage: Usage): number {
  const price = PRICES_PER_MTOK[model];
  if (!price) throw new Error(`no price for model ${model}`);
  return (usage.input_tokens * price.input + usage.output_tokens * price.output) / 1_000_000;
}

/**
 * A deliberately high token count for a string. English is about four characters to a token, so
 * counting two per token over-estimates, which is the safe direction for a spend limit.
 */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 2);
}

/** Upper bound on the cost of one call, before it is made: the input as estimated, and the full output cap. */
export function callUsdAtMost(model: string, inputText: string, maxOutputTokens: number): number {
  return costUsd(model, { input_tokens: estimateTokens(inputText), output_tokens: maxOutputTokens });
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
