import type { Face } from '../dice';
import { describeBet } from './describe-bets';
import { pressStep } from './press';
import { simulate, type SimRoll } from './simulate';
import { parseStrategy, type PlaceBet, type Strategy, type StrategyBet } from './strategy';

/** Every case here is at a $25 table: Place 6 and 8 start at $30, the rest at $25. */
const TABLE = { tableMinimum: 25 };
const single = (bets: StrategyBet[]): Strategy => ({ id: 't', name: 't', description: '', bets });
const totals = (strategy: Strategy, rolls: number[]) => simulate(strategy, rolls, TABLE).net;
const dice = (a: Face, b: Face): SimRoll => ({ total: a + b, faces: [a, b] });
const parse = (bets: unknown[]) => parseStrategy({ id: 't', name: 't', description: '', bets }, 25);

describe('pressStep', () => {
  test('a full press doubles the bet', () => {
    expect(pressStep(30, 'full', 6)).toBe(60);
    expect(pressStep(30, undefined, 6)).toBe(60);
  });

  test('a half press adds half, rounded down to the unit: $30 on the 6 goes to $42, then $60', () => {
    expect(pressStep(30, 'half', 6)).toBe(42);
    expect(pressStep(42, 'half', 6)).toBe(60);
    expect(pressStep(25, 'half', 5)).toBe(35);
  });

  test('a half press adds at least one unit', () => {
    expect(pressStep(6, 'half', 6)).toBe(12);
  });
});

describe('half press on a Place bet', () => {
  const half6 = single([{ kind: 'place', point: 6, amount: 'minimum', presses: 2, pressStyle: 'half' }]);

  test('$30 wins $35 and goes to $42, wins $49 and goes to $60, wins $70 and collects back to $30', () => {
    // 35 + 49 + 70, then a 7 takes the $30 base: 124.
    expect(totals(half6, [6, 6, 6, 7])).toBe(124);
  });

  test('a 7 after two half presses takes the $60 down', () => {
    expect(totals(half6, [6, 6, 7])).toBe(35 + 49 - 60);
  });
});

describe('pressing a hardway', () => {
  const hard8 = (extra: Partial<Extract<StrategyBet, { kind: 'hardway' }>> = {}) =>
    single([{ kind: 'hardway', point: 8, amount: 'minimum', ...extra }]);

  test('a full press ×1: $25 wins $225 and goes to $50, which wins $450 and collects back to $25', () => {
    // 225 + 450, then a 7 takes the $25 base: 650.
    expect(simulate(hard8({ presses: 1 }), [dice(4, 4), dice(4, 4), dice(3, 4)], TABLE).net).toBe(650);
  });

  test('a 7 takes the pressed $50 down, and the easy way resets the bet to $25', () => {
    expect(simulate(hard8({ presses: 1 }), [dice(4, 4), dice(3, 4)], TABLE).net).toBe(225 - 50);
    // Easy 8 loses the $50, then the bet is back at $25 and wins $225.
    expect(simulate(hard8({ presses: 1 }), [dice(4, 4), dice(2, 6), dice(4, 4)], TABLE).net).toBe(225 - 50 + 225);
  });

  test('a half press adds $10 to a $25 hardway, so a 7 then takes $35', () => {
    expect(simulate(hard8({ presses: 1, pressStyle: 'half' }), [dice(4, 4), dice(3, 4)], TABLE).net).toBe(225 - 35);
  });

  test('without presses a hardway stays at its base, as before', () => {
    expect(simulate(hard8(), [dice(4, 4), dice(4, 4), dice(3, 4)], TABLE).net).toBe(225 + 225 - 25);
  });
});

describe('regression on a Place bet', () => {
  const regress6 = single([{ kind: 'place', point: 6, amount: 60, regressTo: 'minimum', presses: 1 }]);

  test('$60 wins $70 and drops to $30, wins $35 and presses to $60, wins $70 and collects back to $30', () => {
    // 70 + 35 + 70, then a 7 takes the $30: 145.
    expect(totals(regress6, [6, 6, 6, 7])).toBe(145);
  });

  test('after the regression a 7 takes only $30', () => {
    expect(totals(regress6, [6, 7])).toBe(70 - 30);
  });

  test('a 7 restarts the bet at $60, so the next win pays $70 again', () => {
    expect(totals(regress6, [6, 7, 6])).toBe(70 - 30 + 70);
  });

  test('a regression without presses stays at $30 after the first win', () => {
    const plain = single([{ kind: 'place', point: 6, amount: 60, regressTo: 30 }]);
    expect(totals(plain, [6, 6, 6, 7])).toBe(70 + 35 + 35 - 30);
  });
});

describe('group half press', () => {
  const place = (point: 6 | 9): PlaceBet => ({
    kind: 'place',
    point,
    amount: 'minimum',
    presses: 2,
    pressScope: 'group',
    pressStyle: 'half',
  });

  test('the 6 goes $30 to $42 and the 9 $25 to $35; the third win collects both back to base', () => {
    // 35 (6) + 35 (9) + 49 (6 at $42), then a 7 takes $30 + $25: 64.
    expect(totals(single([place(6), place(9)]), [6, 9, 6, 7])).toBe(64);
  });
});

describe('parsing press styles and regression', () => {
  test('accepts half presses, hardway presses and a regression', () => {
    const result = parse([
      { kind: 'place', point: 6, amount: 60, regressTo: 'minimum', presses: 2, pressStyle: 'half' },
      { kind: 'hardway', point: 8, amount: 'minimum', presses: 1, pressStyle: 'full' },
    ]);
    expect(result.ok).toBe(true);
  });

  test.each([
    [{ kind: 'place', point: 6, amount: 'minimum', pressStyle: 'half' }, 'pressStyle needs presses'],
    [{ kind: 'hardway', point: 8, amount: 'minimum', pressStyle: 'full' }, 'pressStyle needs presses'],
    [
      { kind: 'place', point: 6, amount: 'minimum', presses: 1, pressStyle: 'triple' },
      'pressStyle must be full or half',
    ],
    [{ kind: 'hardway', point: 8, amount: 'minimum', presses: 5 }, 'presses must be a whole number from 1 to 4'],
    [{ kind: 'place', point: 6, amount: 'minimum', regressTo: 'minimum' }, 'regressTo needs a starting amount'],
    [{ kind: 'place', point: 6, amount: 60, regressTo: 31 }, 'regressTo must be a multiple of $6'],
    [{ kind: 'place', point: 6, amount: 60, regressTo: 60 }, 'must drop below its starting $60'],
    [{ kind: 'place', point: 6, amount: 60, regressTo: 18 }, 'cannot regress below the table minimum of $30'],
    [
      { kind: 'place', point: 6, amount: 60, regressTo: 30, presses: 1, pressScope: 'group' },
      'not with pressScope group',
    ],
  ])('rejects %j', (bet, message) => {
    const result = parse([bet]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain(message);
  });

  test('group press bets must share one press style', () => {
    const result = parse([
      { kind: 'place', point: 6, amount: 'minimum', presses: 2, pressScope: 'group' },
      { kind: 'place', point: 8, amount: 'minimum', presses: 2, pressScope: 'group', pressStyle: 'half' },
    ]);
    expect(result).toEqual({ ok: false, error: 'every group press bet must have the same pressStyle' });
  });
});

describe('describing pressed bets', () => {
  test('names the press style, the regression and the group', () => {
    expect(describeBet({ kind: 'place', point: 6, amount: 60, regressTo: 'minimum', presses: 2 }, 25)).toBe(
      'Place 6 ($60, regress to $30, then full press ×2)',
    );
    expect(describeBet({ kind: 'hardway', point: 8, amount: 'minimum', presses: 2, pressStyle: 'half' }, 25)).toBe(
      'Hard 8 ($25, half press ×2)',
    );
    expect(
      describeBet({ kind: 'place', point: 9, amount: 'minimum', presses: 2, pressScope: 'group', when: 'pointOn' }, 25),
    ).toBe('Place 9 ($25, full press ×2 as a group, point on)');
  });
});
