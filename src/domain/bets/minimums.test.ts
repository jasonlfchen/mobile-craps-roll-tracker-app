import { tableMinimumViolation, MINIMUM_RULES } from './minimums';
import type { StrategyBet } from './strategy';

const pass = (amount: number): StrategyBet => ({
  kind: 'line',
  line: 'pass',
  amount,
  odds: 'none',
  progression: 'flat',
  maxDoublings: 0,
});

describe('MINIMUM_RULES', () => {
  test('line, place and field bets are at or above the table minimum', () => {
    expect(MINIMUM_RULES.pass).toBe('at-or-above');
    expect(MINIMUM_RULES.dontPass).toBe('at-or-above');
    expect(MINIMUM_RULES.field).toBe('at-or-above');
    for (const point of [4, 5, 6, 8, 9, 10] as const) {
      expect(MINIMUM_RULES[`place${point}`]).toBe('at-or-above');
    }
  });

  test('Buy, Lay and hardways are at or above; odds and hop-style bets may be below', () => {
    expect(MINIMUM_RULES.buy4).toBe('at-or-above');
    expect(MINIMUM_RULES.lay10).toBe('at-or-above');
    expect(MINIMUM_RULES.hardSix).toBe('at-or-above');
    expect(MINIMUM_RULES.odds).toBe('below-allowed');
    expect(MINIMUM_RULES.aces).toBe('below-allowed');
    expect(MINIMUM_RULES.aceDeuce).toBe('below-allowed');
  });

  test('any craps and any seven may be below the table minimum', () => {
    expect(MINIMUM_RULES.anyCraps).toBe('below-allowed');
    expect(MINIMUM_RULES.anySeven).toBe('below-allowed');
  });
});

describe('tableMinimumViolation', () => {
  test('flags a Pass bet below the minimum and names the minimum', () => {
    expect(tableMinimumViolation([pass(10)], 15)).toBe('a Pass line bet cannot be below the table minimum of $15');
  });

  test('passes a Pass bet at the minimum and above', () => {
    expect(tableMinimumViolation([pass(15)], 15)).toBeNull();
    expect(tableMinimumViolation([pass(20)], 15)).toBeNull();
  });

  test('ignores an unset amount and any seven', () => {
    expect(tableMinimumViolation([{ kind: 'anySeven', amount: 1 }], 15)).toBeNull();
    expect(tableMinimumViolation([{ kind: 'place', point: 6, amount: 'minimum' }], 15)).toBeNull();
  });
});
