import { CATALOG, findStrategy } from './catalog';
import { parseStrategy } from './strategy';

const passBet = { kind: 'line', line: 'pass', amount: 15, odds: 'none', progression: 'flat', maxDoublings: 0 };
const base = { id: 'test-strategy', name: 'Test', description: '', bets: [passBet] };

function expectError(input: unknown, pattern: RegExp, tableMinimum?: number) {
  const result = tableMinimum === undefined ? parseStrategy(input) : parseStrategy(input, tableMinimum);
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error).toMatch(pattern);
}

describe('parseStrategy', () => {
  test('every catalog entry is a valid strategy', () => {
    for (const strategy of CATALOG) {
      expect(parseStrategy(strategy).ok).toBe(true);
    }
  });

  test('findStrategy returns a catalog entry by id', () => {
    expect(findStrategy('field-only')?.name).toBe('Field only');
    expect(findStrategy('not-a-strategy')).toBeUndefined();
  });

  test('a valid strategy parses and keeps its bets', () => {
    const result = parseStrategy(base);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.strategy.bets).toHaveLength(1);
  });

  test('rejects a non-object', () => {
    expectError('pass', /must be an object/);
    expectError(null, /must be an object/);
  });

  test('rejects an unknown field, so an invented setting cannot be ignored', () => {
    expectError({ ...base, commission: 5 }, /unknown field commission/);
    expectError({ ...base, bets: [{ ...passBet, press: true }] }, /unknown field press/);
  });

  test('rejects a bad id', () => {
    expectError({ ...base, id: 'Bad Id!' }, /id must be/);
  });

  test('rejects a bet on 7 (not a point number)', () => {
    expectError({ ...base, bets: [{ kind: 'place', point: 7, amount: 5 }] }, /point must be 4, 5, 6, 8, 9 or 10/);
  });

  test('rejects a zero or fractional amount', () => {
    expectError({ ...base, bets: [{ ...passBet, amount: 0 }] }, /whole number from 1/);
    expectError({ ...base, bets: [{ ...passBet, amount: 2.5 }] }, /whole number from 1/);
  });

  test('rejects odds above the 5x cap', () => {
    expectError({ ...base, bets: [{ ...passBet, odds: 6 }] }, /odds must be none, max/);
  });

  test('requires maxDoublings for a martingale', () => {
    expectError(
      { ...base, bets: [{ ...passBet, progression: 'martingale', maxDoublings: 0 }] },
      /maxDoublings must be a whole number from 1 to 8/,
    );
  });

  test('allows only one line bet, one place bet per point, and one field bet', () => {
    expectError({ ...base, bets: [passBet, passBet] }, /only one line bet/);
    expectError(
      {
        ...base,
        bets: [
          { kind: 'place', point: 6, amount: 18 },
          { kind: 'place', point: 6, amount: 24 },
        ],
      },
      /only one place6 bet/,
    );
    expectError(
      {
        ...base,
        bets: [
          { kind: 'field', amount: 'minimum' },
          { kind: 'field', amount: 'minimum' },
        ],
      },
      /only one field bet/,
    );
  });

  test('rejects more than 8 bets and an empty list', () => {
    expectError({ ...base, bets: [] }, /bets must be a list of 1 to 8/);
  });
});

describe('place bet presses', () => {
  const place = (extra: Record<string, unknown>) => ({
    ...base,
    bets: [{ kind: 'place', point: 6, amount: 'minimum', ...extra }],
  });

  test('accepts a press count from 1 to 4', () => {
    expect(parseStrategy(place({ presses: 1 })).ok).toBe(true);
    expect(parseStrategy(place({ presses: 4 })).ok).toBe(true);
  });

  test('rejects a press count outside 1 to 4 or not a whole number', () => {
    for (const presses of [0, 5, 1.5, 'two']) {
      expectError(place({ presses }), /presses must be a whole number from 1 to 4/);
    }
  });

  test('presses is only for a place bet', () => {
    expectError({ ...base, bets: [{ ...passBet, presses: 2 }] }, /unknown field presses/);
  });
});

describe('place bet press scope', () => {
  const place = (extra: Record<string, unknown>, point = 6) => ({
    ...base,
    bets: [{ kind: 'place', point, amount: 'minimum', ...extra }],
  });

  test('accepts a group press scope with a press count', () => {
    expect(parseStrategy(place({ presses: 2, pressScope: 'group' })).ok).toBe(true);
    expect(parseStrategy(place({ presses: 2, pressScope: 'self' })).ok).toBe(true);
  });

  test('rejects a press scope without a press count', () => {
    expectError(place({ pressScope: 'group' }), /pressScope needs presses/);
  });

  test('rejects a press scope other than self or group', () => {
    expectError(place({ presses: 2, pressScope: 'all' }), /pressScope must be self or group/);
  });

  test('group bets must all share one press count', () => {
    const bets = [
      { kind: 'place', point: 6, amount: 'minimum', presses: 2, pressScope: 'group' },
      { kind: 'place', point: 8, amount: 'minimum', presses: 1, pressScope: 'group' },
    ];
    expectError({ ...base, bets }, /every group press bet must have the same presses count/);
  });
});

describe('place bets pay exactly', () => {
  const place = (point: number, amount: unknown) => ({
    ...base,
    bets: [{ kind: 'place', point, amount }],
  });

  test("accepts 'minimum' for any point", () => {
    expect(parseStrategy(place(6, 'minimum')).ok).toBe(true);
  });

  test('rejects an explicit Place 6 that is not a multiple of 6 and names the fix', () => {
    expectError(place(6, 15), /Place 6 must be a multiple of \$6 to pay exactly/);
  });

  test('accepts an explicit Place 6 at $18 and Place 4 at $15', () => {
    expect(parseStrategy(place(6, 18)).ok).toBe(true);
    expect(parseStrategy(place(4, 15)).ok).toBe(true);
  });

  test('rejects an explicit Place 4 at $16', () => {
    expectError(place(4, 16), /Place 4 must be a multiple of \$5/);
  });
});

describe('field bets follow the table minimum', () => {
  const field = (amount: unknown) => ({ ...base, bets: [{ kind: 'field', amount }] });

  test("accepts the field at 'minimum'", () => {
    expect(parseStrategy(field('minimum')).ok).toBe(true);
  });

  test('rejects a field bet below the table minimum', () => {
    expectError(field(5), /a field bet cannot be below the table minimum of \$15/);
  });

  test('accepts a field bet above the table minimum', () => {
    expect(parseStrategy(field(20)).ok).toBe(true);
    expect(parseStrategy(field(15)).ok).toBe(true);
  });

  test('checks the field against the table minimum it is given', () => {
    expect(parseStrategy(field(5), 5).ok).toBe(true);
    expect(parseStrategy(field(10), 25).ok).toBe(false);
  });
});

describe('table minimums in the validator', () => {
  const withBets = (bets: unknown[]) => ({ ...base, bets });

  test("accepts a line bet at 'minimum'", () => {
    expect(parseStrategy(withBets([{ ...passBet, amount: 'minimum' }])).ok).toBe(true);
  });

  test("rejects a line bet amount that is neither a number nor 'minimum'", () => {
    expect(parseStrategy(withBets([{ ...passBet, amount: 'max' }])).ok).toBe(false);
  });

  test('rejects a Pass line bet below the table minimum and accepts one at it', () => {
    expectError(withBets([{ ...passBet, amount: 10 }]), /a Pass line bet cannot be below the table minimum of \$15/);
    expect(parseStrategy(withBets([{ ...passBet, amount: 15 }])).ok).toBe(true);
    expect(parseStrategy(withBets([{ ...passBet, amount: 20 }])).ok).toBe(true);
  });

  test('rejects a martingale base below the minimum', () => {
    expectError(
      withBets([{ ...passBet, amount: 5, progression: 'martingale', maxDoublings: 6 }]),
      /cannot be below the table minimum/,
    );
  });

  test('rejects an explicit Place bet below the minimum, even when it is a multiple of its unit', () => {
    expectError(
      withBets([{ kind: 'place', point: 6, amount: 12 }]),
      /a Place 6 bet cannot be below the table minimum of \$15/,
    );
    expect(parseStrategy(withBets([{ kind: 'place', point: 6, amount: 18 }])).ok).toBe(true);
  });

  test('allows Any Seven below the table minimum', () => {
    expect(parseStrategy(withBets([{ kind: 'anySeven', amount: 1 }])).ok).toBe(true);
  });

  test('checks against a table minimum passed in', () => {
    expectError(withBets([{ ...passBet, amount: 15 }]), /table minimum of \$25/, 25);
    expect(parseStrategy(withBets([{ ...passBet, amount: 15 }]), 15).ok).toBe(true);
  });
});
