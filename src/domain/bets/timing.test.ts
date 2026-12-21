import { mulberry32, rollDice, rollTotals } from './random';
import { simulate, walkForward, type SimOptions } from './simulate';
import { parseStrategy, type Strategy } from './strategy';

const run = (strategy: Strategy, rolls: Parameters<typeof simulate>[1], options: SimOptions = {}) =>
  simulate(strategy, rolls, { tableMinimum: 1, ...options });

const single = (bets: Strategy['bets']): Strategy => ({ id: 't', name: 't', description: '', bets });

describe('bet timing', () => {
  test('a pointOn Place 6 is off on the come-out and works once the point is on', () => {
    const place = single([{ kind: 'place', point: 6, amount: 6, when: 'pointOn' }]);
    // Come-out 6 sets the point (the bet is off), then a 6 with the point on pays 7:6.
    expect(run(place, [6, 6]).net).toBe(7);
  });

  test('a come-out 7 does not take down a pointOn Place bet, but does take an always one', () => {
    const pointOn = single([{ kind: 'place', point: 6, amount: 6, when: 'pointOn' }]);
    const always = single([{ kind: 'place', point: 6, amount: 6 }]);
    expect(run(pointOn, [7])).toMatchObject({ net: 0, wagered: 0 });
    expect(run(always, [7]).net).toBe(-6);
  });

  test('a pointOn Place bet loses on a seven-out', () => {
    const place = single([{ kind: 'place', point: 8, amount: 6, when: 'pointOn' }]);
    expect(run(place, [4, 7]).net).toBe(-6);
  });

  test('a comeOut field bet acts only on come-out rolls', () => {
    const field = single([{ kind: 'field', amount: 5, when: 'comeOut' }]);
    // The come-out 4 wins the field and sets the point; the next 4 (point on) is not bet.
    expect(run(field, [4, 4], { tableMinimum: 5 })).toMatchObject({ net: 5, wagered: 5 });
  });

  test('a pointOn Any Seven is not bet on the come-out', () => {
    const anySeven = single([{ kind: 'anySeven', amount: 1, when: 'pointOn' }]);
    expect(run(anySeven, [7]).net).toBe(0);
    expect(run(anySeven, [4, 7]).net).toBe(4);
  });

  test('roll objects and plain totals give the same result', () => {
    const place = single([{ kind: 'place', point: 6, amount: 6 }]);
    const totals = rollTotals(mulberry32(5), 200);
    expect(
      run(
        place,
        totals.map((total) => ({ total })),
      ),
    ).toEqual(run(place, totals));
  });

  test('walkForward accepts roll objects', () => {
    const totals = rollTotals(mulberry32(6), 100);
    const place = single([{ kind: 'place', point: 6, amount: 6 }]);
    const rolls = totals.map((total) => ({ total }));
    expect(walkForward(place, rolls, { tableMinimum: 1 })).toEqual(walkForward(place, totals, { tableMinimum: 1 }));
  });
});

describe('rollDice', () => {
  test('draws the same totals as rollTotals for the same seed', () => {
    const totals = rollTotals(mulberry32(42), 500);
    const dice = rollDice(mulberry32(42), 500);
    expect(dice.map(([a, b]) => a + b)).toEqual(totals);
  });
});

describe('parseStrategy timing', () => {
  const strategy = (bet: Record<string, unknown>) => ({ id: 's', name: 'S', description: '', bets: [bet] });

  test('accepts when on place, field and anySeven bets', () => {
    expect(parseStrategy(strategy({ kind: 'place', point: 6, amount: 'minimum', when: 'pointOn' })).ok).toBe(true);
    expect(parseStrategy(strategy({ kind: 'field', amount: 'minimum', when: 'comeOut' })).ok).toBe(true);
    expect(parseStrategy(strategy({ kind: 'anySeven', amount: 1, when: 'always' })).ok).toBe(true);
  });

  test('keeps when in the parsed bet, and leaves it out when omitted', () => {
    const withWhen = parseStrategy(strategy({ kind: 'place', point: 6, amount: 'minimum', when: 'pointOn' }));
    const without = parseStrategy(strategy({ kind: 'place', point: 6, amount: 'minimum' }));
    expect(withWhen.ok && withWhen.strategy.bets[0]).toEqual({
      kind: 'place',
      point: 6,
      amount: 'minimum',
      when: 'pointOn',
    });
    expect(without.ok && without.strategy.bets[0]).toEqual({ kind: 'place', point: 6, amount: 'minimum' });
  });

  test('refuses an unknown timing', () => {
    const result = parseStrategy(strategy({ kind: 'place', point: 6, amount: 'minimum', when: 'later' }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/when must be always, pointOn or comeOut/);
  });

  test('line bets take no timing', () => {
    const line = { kind: 'line', line: 'pass', amount: 15, odds: 'none', progression: 'flat', maxDoublings: 0 };
    const result = parseStrategy(strategy({ ...line, when: 'pointOn' }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/unknown field when/);
  });
});
