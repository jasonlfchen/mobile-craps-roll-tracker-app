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
