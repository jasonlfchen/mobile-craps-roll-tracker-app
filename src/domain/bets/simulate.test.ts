import { CATALOG } from './catalog';
import { houseEdge } from './edge';
import { mulberry32, rollTotals } from './random';
import { monteCarlo, simulate, walkForward } from './simulate';
import type { Strategy } from './strategy';

const single = (bets: Strategy['bets']): Strategy => ({ id: 't', name: 't', description: '', bets });
const pass = (amount: number, odds: 'none' | 'max' = 'none') =>
  single([{ kind: 'line', line: 'pass', amount, odds, progression: 'flat', maxDoublings: 0 }]);
const dontPass = (amount: number, odds: 'none' | 'max' = 'none') =>
  single([{ kind: 'line', line: 'dontPass', amount, odds, progression: 'flat', maxDoublings: 0 }]);

describe('field bet', () => {
  test('wins on 2 at 2:1, 12 at 3:1, other field numbers at 1:1, loses on 5 to 8', () => {
    const field = single([{ kind: 'field', amount: 5 }]);
    expect(simulate(field, [2]).net).toBe(10);
    expect(simulate(field, [12]).net).toBe(15);
    expect(simulate(field, [4]).net).toBe(5);
    expect(simulate(field, [6]).net).toBe(-5);
  });
});

describe('pass line, hand-checked', () => {
  test('a come-out 7 wins even money', () => {
    expect(simulate(pass(10), [7]).net).toBe(10);
  });

  test('a come-out 2 loses', () => {
    expect(simulate(pass(10), [2]).net).toBe(-10);
  });

  test('point made wins, seven-out loses', () => {
    expect(simulate(pass(10), [6, 6]).net).toBe(10);
    expect(simulate(pass(10), [6, 7]).net).toBe(-10);
  });

  test('max odds on a 6 pay 6:5 on the odds (5x a $10 bet = $50, winning $60)', () => {
    expect(simulate(pass(10, 'max'), [6, 6]).net).toBe(70);
  });

  test('max odds on a 6 lose with the point (odds lost too)', () => {
    expect(simulate(pass(10, 'max'), [6, 7]).net).toBe(-60);
  });

  test('a session that ends with the point still on leaves the bet out of the wagered total', () => {
    const result = simulate(pass(10, 'max'), [6]);
    expect(result.net).toBe(0);
    expect(result.wagered).toBe(0);
  });
});

describe("don't pass, hand-checked", () => {
  test('a come-out 12 is a push', () => {
    expect(simulate(dontPass(10), [12]).net).toBe(0);
  });

  test('a come-out 2 wins, a come-out 7 loses', () => {
    expect(simulate(dontPass(10), [2]).net).toBe(10);
    expect(simulate(dontPass(10), [7]).net).toBe(-10);
  });

  test('a seven before the point wins, the point loses', () => {
    expect(simulate(dontPass(10), [6, 7]).net).toBe(10);
    expect(simulate(dontPass(10), [6, 6]).net).toBe(-10);
  });

  test('lay odds win rounded down: max odds on a 6 ($50 laid) pays $41 on a seven, so $10 + $41', () => {
    expect(simulate(dontPass(10, 'max'), [6, 7]).net).toBe(51);
  });
});

describe('place bets', () => {
  test('place 6 pays 7:6 and stays up until a 7 takes it down', () => {
    const place6 = single([{ kind: 'place', point: 6, amount: 6 }]);
    expect(simulate(place6, [6]).net).toBe(7);
    expect(simulate(place6, [6, 6]).net).toBe(14);
    // Win 7 on the 6, then the 7 takes the $6 down: +7 - 6.
    expect(simulate(place6, [6, 7]).net).toBe(1);
  });

  test('place 6 and 8 together: a 6 then a 7 nets 7 - 12', () => {
    const both = single([
      { kind: 'place', point: 6, amount: 6 },
      { kind: 'place', point: 8, amount: 6 },
    ]);
    expect(simulate(both, [6, 7]).net).toBe(7 - 12);
  });

  test('payouts are rounded down to whole dollars: $5 on the 6 pays $5, not $5.83', () => {
    expect(simulate(single([{ kind: 'place', point: 6, amount: 5 }]), [6]).net).toBe(5);
  });
});

describe('martingale', () => {
  test('doubles after a loss and resets after a win', () => {
    const martingale = single([
      { kind: 'line', line: 'pass', amount: 5, odds: 'none', progression: 'martingale', maxDoublings: 6 },
    ]);
    // Lose $5 (2), lose $10 (3), win $20 (natural 7): net +5 on $35 wagered.
    const result = simulate(martingale, [2, 3, 7]);
    expect(result.net).toBe(5);
    expect(result.wagered).toBe(35);
  });
});

describe('bankroll limit', () => {
  test('stops betting once the net reaches minus the bankroll', () => {
    const result = simulate(pass(10), [2, 2, 2], { bankroll: 10 });
    expect(result.busted).toBe(true);
    expect(result.rollsPlayed).toBe(1);
    expect(result.net).toBe(-10);
  });

  test('tracks the largest fall from a peak', () => {
    const result = simulate(pass(10), [7, 2, 2]);
    expect(result.net).toBe(-10);
    expect(result.maxDrawdown).toBe(20);
  });
});

describe('simulator against the closed-form house edges (long seeded sessions)', () => {
  const ROLLS = 1_000_000;
  const totals = rollTotals(mulberry32(20260101), ROLLS);

  test('field: edge 1/36 on every roll', () => {
    const result = simulate(single([{ kind: 'field', amount: 1 }]), totals.slice(0, 200_000));
    expect(-result.net / result.wagered).toBeCloseTo(houseEdge('field'), 2);
  });

  test('pass line without odds: edge 1.41%', () => {
    const result = simulate(pass(1), totals);
    expect(-result.net / result.wagered).toBeCloseTo(houseEdge('pass'), 2);
  });

  test("don't pass without odds: edge 1.36%", () => {
    const result = simulate(dontPass(1), totals);
    expect(-result.net / result.wagered).toBeCloseTo(houseEdge('dontPass'), 2);
  });
});

describe('monte carlo', () => {
  test('is reproducible for the same seed', () => {
    const options = { seed: 7, sessions: 50, rollsPerSession: 100 };
    expect(monteCarlo(pass(10, 'max'), options)).toEqual(monteCarlo(pass(10, 'max'), options));
  });

  test('a martingale with a small bankroll is ruined often', () => {
    const martingale = single([
      { kind: 'line', line: 'pass', amount: 10, odds: 'none', progression: 'martingale', maxDoublings: 8 },
    ]);
    const result = monteCarlo(martingale, { seed: 1, sessions: 200, rollsPerSession: 200, bankroll: 100 });
    expect(result.riskOfRuin).toBeGreaterThan(0.2);
  });

  test('every catalog strategy runs without error on a seeded session', () => {
    const totals = rollTotals(mulberry32(3), 300);
    for (const strategy of CATALOG) expect(() => simulate(strategy, totals)).not.toThrow();
  });
});

describe('walk-forward', () => {
  test('a short session cannot give a verdict', () => {
    const result = walkForward(pass(10), [7, 2, 6, 6, 7, 8, 4, 4, 9, 9]);
    expect(result.verdict).toBe('insufficient-rolls');
  });

  test('halves the session and reports both segments', () => {
    const totals = rollTotals(mulberry32(9), 400);
    const result = walkForward(pass(10), totals);
    expect(result.inSample.rolls + result.outOfSample.rolls).toBe(400);
  });
});
