import { DEFAULT_BETTING_SETUP, MAX_BANKROLL, MAX_TABLE_MINIMUM, parseBettingSetup } from './setup';

describe('parseBettingSetup', () => {
  test('the defaults are a valid setup', () => {
    expect(parseBettingSetup(DEFAULT_BETTING_SETUP)).toEqual({ ok: true, setup: DEFAULT_BETTING_SETUP });
  });

  test('accepts a $25 table, $300 bankroll and a catalog strategy', () => {
    const result = parseBettingSetup({ tableMinimum: 25, bankroll: 300, strategyId: 'field-only' });
    expect(result).toEqual({ ok: true, setup: { tableMinimum: 25, bankroll: 300, strategyId: 'field-only' } });
  });

  test('rejects a table minimum that is zero, fractional or above the limit', () => {
    for (const tableMinimum of [0, 2.5, MAX_TABLE_MINIMUM + 1]) {
      const result = parseBettingSetup({ ...DEFAULT_BETTING_SETUP, tableMinimum });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors.tableMinimum).toMatch(/whole dollar/);
    }
  });

  test('rejects a bankroll that is zero, negative, fractional or above the limit', () => {
    for (const bankroll of [0, -5, 10.5, MAX_BANKROLL + 1]) {
      const result = parseBettingSetup({ ...DEFAULT_BETTING_SETUP, bankroll });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors.bankroll).toMatch(/whole dollar/);
    }
  });

  test('rejects a strategy id that is not in the catalog', () => {
    const result = parseBettingSetup({ ...DEFAULT_BETTING_SETUP, strategyId: 'made-up' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.strategyId).toBeDefined();
  });

  test('reports every wrong field at once, and nothing for the right ones', () => {
    const result = parseBettingSetup({ tableMinimum: 0, bankroll: 500, strategyId: 'nope' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.errors).sort()).toEqual(['strategyId', 'tableMinimum']);
  });

  test('a non-object input fails every field', () => {
    const result = parseBettingSetup(null);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.errors).sort()).toEqual(['bankroll', 'strategyId', 'tableMinimum']);
  });
});
