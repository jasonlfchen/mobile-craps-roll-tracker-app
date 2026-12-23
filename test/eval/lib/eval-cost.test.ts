import { Budget, BudgetExceeded, callUsdAtMost, costUsd, estimateTokens, MAX_NARRATION_CHARS } from './eval-cost';

describe('costUsd', () => {
  test('a million input tokens and a million output tokens, at each model price', () => {
    expect(costUsd('claude-haiku-5-5', { input_tokens: 1_000_000, output_tokens: 1_000_000 })).toBeCloseTo(0.6, 12);
    expect(costUsd('claude-opus-5-5', { input_tokens: 1_000_000, output_tokens: 1_000_000 })).toBeCloseTo(24, 12);
  });

  test('a small call is priced from its own counts', () => {
    // 2,000 input and 150 output on Opus: 2000 * 4 / 1e6 + 150 * 20 / 1e6 = 0.008 + 0.003
    expect(costUsd('claude-opus-5-5', { input_tokens: 2_000, output_tokens: 150 })).toBeCloseTo(0.011, 12);
  });

  test('cache writes cost 1.25x the input price and reads 0.1x', () => {
    const usage = { input_tokens: 0, output_tokens: 0 };
    expect(costUsd('claude-haiku-5-5', { ...usage, cache_creation_input_tokens: 1_000_000 })).toBeCloseTo(0.125, 12);
    expect(costUsd('claude-haiku-5-5', { ...usage, cache_read_input_tokens: 1_000_000 })).toBeCloseTo(0.01, 12);
    // A call with no cache fields, or null ones, costs what it did before caching.
    const plain = { input_tokens: 2_000, output_tokens: 150 };
    expect(
      costUsd('claude-opus-5-5', { ...plain, cache_creation_input_tokens: null, cache_read_input_tokens: null }),
    ).toBeCloseTo(costUsd('claude-opus-5-5', plain), 12);
  });

  test('a model without a price is an error, not a zero', () => {
    expect(() => costUsd('claude-unknown', { input_tokens: 1, output_tokens: 1 })).toThrow(/no price for model/);
  });
});

describe('worst-case estimates', () => {
  test('estimateTokens counts two characters to a token, the high side', () => {
    expect(estimateTokens('abcd')).toBe(2);
    expect(estimateTokens('abc')).toBe(2);
  });

  test('a worst-case judge call with a full-length narration and a 2,000-token reply stays under five cents', () => {
    const judgeInput = 'x'.repeat(1_500 + 1_000 + MAX_NARRATION_CHARS);
    expect(callUsdAtMost('claude-opus-5-5', judgeInput, 2000)).toBeLessThan(0.05);
  });

  test('a cached call’s worst case prices the whole input as a cache write', () => {
    const text = 'x'.repeat(4_000); // 2,000 tokens
    const plain = callUsdAtMost('claude-haiku-5-5', text, 0);
    expect(callUsdAtMost('claude-haiku-5-5', text, 0, { cached: true })).toBeCloseTo(plain * 1.25, 12);
    // Any split of those tokens between plain input, writes and reads costs no more.
    expect(
      costUsd('claude-haiku-5-5', { input_tokens: 500, cache_creation_input_tokens: 1_500, output_tokens: 0 }),
    ).toBeLessThanOrEqual(callUsdAtMost('claude-haiku-5-5', text, 0, { cached: true }));
  });
});

describe('Budget', () => {
  test('lets a call through while the worst case fits, and records spend', () => {
    const budget = new Budget(1);
    budget.require(0.4);
    budget.record(0.4);
    budget.require(0.5);
    budget.record(0.5);
    expect(budget.spentUsd).toBeCloseTo(0.9, 12);
  });

  test('refuses a call whose worst case would take the total past the limit', () => {
    const budget = new Budget(1);
    budget.record(0.9);
    expect(() => budget.require(0.2)).toThrow(BudgetExceeded);
    // A refused call is not recorded, so the total stays where it was.
    expect(budget.spentUsd).toBeCloseTo(0.9, 12);
  });

  test('a zero or negative limit is an error', () => {
    expect(() => new Budget(0)).toThrow(/positive/);
    expect(() => new Budget(-3)).toThrow(/positive/);
  });
});
