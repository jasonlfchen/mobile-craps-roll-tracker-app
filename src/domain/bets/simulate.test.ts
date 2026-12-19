import { CATALOG } from './catalog';
import { houseEdge } from './edge';
import { DEFAULT_PAYOUTS } from './payouts';
import { mulberry32, rollTotals } from './random';
import { monteCarlo, simulate, walkForward, type SimOptions } from './simulate';

import type { PlaceBet, Strategy } from './strategy';
import type { PointNumber } from './edge';

/** Mechanics tests run with no table minimum; the minimum rules have their own tests at the end. */
const run = (strategy: Strategy, totals: readonly number[], options: SimOptions = {}) =>
  simulate(strategy, totals, { tableMinimum: 1, ...options });

const single = (bets: Strategy['bets']): Strategy => ({ id: 't', name: 't', description: '', bets });
const pass = (amount: number, odds: 'none' | 'max' = 'none') =>
  single([{ kind: 'line', line: 'pass', amount, odds, progression: 'flat', maxDoublings: 0 }]);
const dontPass = (amount: number, odds: 'none' | 'max' = 'none') =>
  single([{ kind: 'line', line: 'dontPass', amount, odds, progression: 'flat', maxDoublings: 0 }]);

describe('field bet', () => {
  test('wins on 2 at 2:1, 12 at 3:1, other field numbers at 1:1, loses on 5 to 8', () => {
    const field = single([{ kind: 'field', amount: 5 }]);
    expect(run(field, [2], { tableMinimum: 5 }).net).toBe(10);
    expect(run(field, [12], { tableMinimum: 5 }).net).toBe(15);
    expect(run(field, [4], { tableMinimum: 5 }).net).toBe(5);
    expect(run(field, [6], { tableMinimum: 5 }).net).toBe(-5);
  });
});

describe('pass line, hand-checked', () => {
  test('a come-out 7 wins even money', () => {
    expect(run(pass(10), [7]).net).toBe(10);
  });

  test('a come-out 2 loses', () => {
    expect(run(pass(10), [2]).net).toBe(-10);
  });

  test('point made wins, seven-out loses', () => {
    expect(run(pass(10), [6, 6]).net).toBe(10);
    expect(run(pass(10), [6, 7]).net).toBe(-10);
  });

  test('max odds on a 6 pay 6:5 on the odds (5x a $10 bet = $50, winning $60)', () => {
    expect(run(pass(10, 'max'), [6, 6]).net).toBe(70);
  });

  test('max odds on a 6 lose with the point (odds lost too)', () => {
    expect(run(pass(10, 'max'), [6, 7]).net).toBe(-60);
  });

  test('a session that ends with the point still on leaves the bet out of the wagered total', () => {
    const result = run(pass(10, 'max'), [6]);
    expect(result.net).toBe(0);
    expect(result.wagered).toBe(0);
  });
});

describe("don't pass, hand-checked", () => {
  test('a come-out 12 is a push', () => {
    expect(run(dontPass(10), [12]).net).toBe(0);
  });

  test('a come-out 2 wins, a come-out 7 loses', () => {
    expect(run(dontPass(10), [2]).net).toBe(10);
    expect(run(dontPass(10), [7]).net).toBe(-10);
  });

  test('a seven before the point wins, the point loses', () => {
    expect(run(dontPass(10), [6, 7]).net).toBe(10);
    expect(run(dontPass(10), [6, 6]).net).toBe(-10);
  });

  test('lay odds win rounded down: max odds on a 6 ($50 laid) pays $41 on a seven, so $10 + $41', () => {
    expect(run(dontPass(10, 'max'), [6, 7]).net).toBe(51);
  });
});

describe('place bets', () => {
  test('place 6 pays 7:6 and stays up until a 7 takes it down', () => {
    const place6 = single([{ kind: 'place', point: 6, amount: 6 }]);
    expect(run(place6, [6]).net).toBe(7);
    expect(run(place6, [6, 6]).net).toBe(14);
    // Win 7 on the 6, then the 7 takes the $6 down: +7 - 6.
    expect(run(place6, [6, 7]).net).toBe(1);
  });

  test('place 6 and 8 together: a 6 then a 7 nets 7 - 12', () => {
    const both = single([
      { kind: 'place', point: 6, amount: 6 },
      { kind: 'place', point: 8, amount: 6 },
    ]);
    expect(run(both, [6, 7]).net).toBe(7 - 12);
  });

  test('payouts are rounded down to whole dollars: $5 on the 6 pays $5, not $5.83', () => {
    expect(run(single([{ kind: 'place', point: 6, amount: 5 }]), [6]).net).toBe(5);
  });
});

describe('place bets at the table minimum and auto-buy', () => {
  const placeOne = (point: 4 | 6, amount: number | 'minimum') => single([{ kind: 'place', point, amount }]);

  test("'minimum' on a $15 table: Place 6 is $18 and pays $21 on a 6", () => {
    expect(run(placeOne(6, 'minimum'), [6], { tableMinimum: 15 }).net).toBe(21);
  });

  test("'minimum' on a $15 table: Place 4 is $15 and pays $27 on a 4", () => {
    expect(run(placeOne(4, 'minimum'), [4], { tableMinimum: 15 }).net).toBe(27);
  });

  test('Place 4 at $20 auto-buys: 2:1 less the $1 commission, so +$39', () => {
    expect(run(placeOne(4, 20), [4]).net).toBe(39);
  });

  test('Place 4 at $25 auto-buys: $50 less $1 commission, so +$49', () => {
    expect(run(placeOne(4, 25), [4]).net).toBe(49);
  });

  test('Place 6 never auto-buys: $30 on the 6 is a Place bet paying 7:6, so +$35', () => {
    expect(run(placeOne(6, 30), [6]).net).toBe(35);
  });

  test('a Place 4 below the threshold is a Place bet at 9:5', () => {
    expect(run(placeOne(4, 15), [4]).net).toBe(27);
  });

  test('the auto-buy threshold comes from config: raising it turns the $25 Buy back into a Place bet', () => {
    const high = { ...DEFAULT_PAYOUTS, autoBuyMinimum: 50 };
    expect(run(placeOne(4, 25), [4], { payouts: high }).net).toBe(45);
  });
});

describe('field at the table minimum', () => {
  test("'minimum' field is the table minimum: $25 on a $25 table wins $50 on a 2", () => {
    expect(run(single([{ kind: 'field', amount: 'minimum' }]), [2], { tableMinimum: 25 }).net).toBe(50);
  });

  test("'minimum' Pass line follows the table: $25 on a $25 table wins $25 on a 7", () => {
    const pass = single([
      { kind: 'line', line: 'pass', amount: 'minimum', odds: 'none', progression: 'flat', maxDoublings: 0 },
    ]);
    expect(run(pass, [7], { tableMinimum: 25 }).net).toBe(25);
  });

  test("'minimum' martingale Pass line doubles from the table minimum: $25, lose, then win $50 back", () => {
    const martingale = single([
      { kind: 'line', line: 'pass', amount: 'minimum', odds: 'none', progression: 'martingale', maxDoublings: 2 },
    ]);
    // Come-out 2 loses $25; the next come-out bets $50 and wins on 7: net $25.
    expect(run(martingale, [2, 7], { tableMinimum: 25 }).net).toBe(25);
  });

  test("'minimum' field on a $15 table loses $15 on a 5", () => {
    expect(simulate(single([{ kind: 'field', amount: 'minimum' }]), [5]).net).toBe(-15);
  });
});

describe('field below the table minimum', () => {
  test('a $5 field bet on a $15 table is refused, not simulated', () => {
    expect(() => simulate(single([{ kind: 'field', amount: 5 }]), [2])).toThrow(/below the table minimum of \$15/);
  });

  test('a field bet above the minimum is allowed: $20 on a $15 table wins $40 on a 2', () => {
    expect(run(single([{ kind: 'field', amount: 20 }]), [2]).net).toBe(40);
  });
});

describe('martingale', () => {
  test('doubles after a loss and resets after a win', () => {
    const martingale = single([
      { kind: 'line', line: 'pass', amount: 5, odds: 'none', progression: 'martingale', maxDoublings: 6 },
    ]);
    // Lose $5 (2), lose $10 (3), win $20 (natural 7): net +5 on $35 wagered.
    const result = run(martingale, [2, 3, 7]);
    expect(result.net).toBe(5);
    expect(result.wagered).toBe(35);
  });
});

describe('power press on a Place bet, $15 table', () => {
  // Place 6 at the table minimum is $18, which pays 7:6, so each win is $21 on $18.
  const press = (presses?: number) =>
    single([{ kind: 'place', point: 6, amount: 'minimum', ...(presses ? { presses } : {}) }]);
  const pressed = press(2);
  const table = { tableMinimum: 15 };

  test('without a press the bet stays at $18: four wins are four $21 profits', () => {
    expect(run(press(), [6, 6, 6, 6], table).net).toBe(84);
  });

  test('two presses double the bet, the third win collects and drops it back to $18, the cycle repeats', () => {
    // Wins: $21 on $18, $42 on $36, $84 on $72 (collect, back to $18), then $21 on $18.
    expect(run(pressed, [6, 6, 6, 6], table).net).toBe(168);
  });

  test('a seven after two presses takes the doubled $72 down', () => {
    // Wins $21 and $42, then the $72 bet is lost.
    expect(run(pressed, [6, 6, 7], table).net).toBe(-9);
  });

  test('a seven after the collect takes only the base $18', () => {
    // Wins $21, $42 and $84, then the $18 base is lost.
    expect(run(pressed, [6, 6, 6, 7], table).net).toBe(129);
  });

  test('a seven restarts the press cycle from the base bet', () => {
    // -$9 after the first seven, then a single $18 win pays $21 with no press in progress.
    expect(run(pressed, [6, 6, 7, 6], table).net).toBe(12);
  });

  test('the catalog power press has a house edge between the 6/8 and 5/9 edges, as every table bet does', () => {
    const strategy = CATALOG.find((s) => s.id === 'power-press-inside');
    expect(strategy).toBeDefined();
    const result = monteCarlo(strategy!, { seed: 11, sessions: 400, rollsPerSession: 300, tableMinimum: 15 });
    // 6 and 8 carry 1.52%, 5 and 9 carry 4%. Pressing changes the stake, not the edge per dollar.
    expect(result.houseEdge).toBeGreaterThan(0.01);
    expect(result.houseEdge).toBeLessThan(0.05);
  });

  test('the monte carlo house edge for the pressed Place 6 stays close to the flat bet', () => {
    const result = monteCarlo(pressed, { seed: 7, sessions: 400, rollsPerSession: 300, tableMinimum: 15 });
    expect(result.houseEdge).toBeGreaterThan(0);
    expect(result.houseEdge).toBeLessThan(0.02);
  });
});

describe('uptown press: one shared count across the group, $25 table', () => {
  // 6 and 8 at $30 pay $35 on a win. 9 and 10 at $25 pay $35 (9 is 7:5; 10 is a Buy here, not tested).
  const table = { tableMinimum: 25 };
  const place = (point: number, presses?: number, group = true): PlaceBet => ({
    kind: 'place' as const,
    point: point as PointNumber,
    amount: 'minimum' as const,
    ...(presses ? { presses } : {}),
    ...(presses && group ? { pressScope: 'group' as const } : {}),
  });
  const uptown = (points: number[]) => single(points.map((point) => place(point, 2)));
  const selfPress = (points: number[]) => single(points.map((point) => place(point, 2, false)));

  test('two presses on any numbers, the third win collects and regresses every group bet', () => {
    // 6 wins $35 and presses to $60, 9 wins $35 and presses to $50, the pressed 6 wins $70 and collects.
    expect(run(uptown([6, 9]), [6, 9, 6], table).net).toBe(140);
  });

  test('after the collect the 9 is back at $25, so its next win is $35 again', () => {
    expect(run(uptown([6, 9]), [6, 9, 6, 9], table).net).toBe(175);
  });

  test('a collect on an unpressed number still regresses the pressed ones', () => {
    // $35 (6 to $60), $35 (9 to $50), then the 8 at $30 wins $35 and collects. The 6, 8 and 9 are all at base.
    // A 7 then takes $30 + $30 + $25 = $85 from $105 of wins, so the net is $20.
    expect(run(uptown([6, 8, 9]), [6, 9, 8, 7], table).net).toBe(20);
  });

  test('a seven before the third hit loses the pressed amounts and the initial bets', () => {
    // Wins $35 and $35. The pressed 6 ($60) and 9 ($50) go down: -$110. Net -$40.
    expect(run(uptown([6, 9]), [6, 9, 7], table).net).toBe(-40);
  });

  test('the full four-number board costs $110 when a seven comes first', () => {
    expect(run(uptown([6, 8, 9, 10]), [7], table).net).toBe(-110);
  });

  test('a 7 after one press loses the pressed six and the rest of the board', () => {
    // Win $35 on 6 (pressed to $60). The 7 takes $60 + $30 + $25 + $25 = $140. Net -$105.
    expect(run(uptown([6, 8, 9, 10]), [6, 7], table).net).toBe(-105);
  });

  test('a seven restarts the shared count', () => {
    // -$40 after the 7 (wins $70, loses $110), then a single 6 at base wins $35: -$5.
    expect(run(uptown([6, 9]), [6, 9, 7, 6], table).net).toBe(-5);
  });

  test('per-number scope keeps each number on its own count, so the board differs after the same rolls', () => {
    // Group: the third win (the 9) collects both, so the 7 takes only $30 + $25 = $55 and the net is $85.
    expect(run(uptown([6, 9]), [6, 9, 9, 7], table).net).toBe(85);
    // Per number: the 6 is still pressed to $60 and the 9 to $100 when the 7 comes, so it takes $160 and the net is -$20.
    expect(run(selfPress([6, 9]), [6, 9, 9, 7], table).net).toBe(-20);
  });
});

describe('uptown press catalog entry', () => {
  test('the catalog uptown press has a house edge between the 6/8 and the 9/10 edges', () => {
    const strategy = CATALOG.find((s) => s.id === 'uptown-press');
    expect(strategy).toBeDefined();
    const result = monteCarlo(strategy!, { seed: 13, sessions: 400, rollsPerSession: 300, tableMinimum: 25 });
    expect(result.houseEdge).toBeGreaterThan(0.01);
    expect(result.houseEdge).toBeLessThan(0.05);
  });
});

describe('bankroll limit', () => {
  test('stops betting once the net reaches minus the bankroll', () => {
    const result = run(pass(10), [2, 2, 2], { bankroll: 10 });
    expect(result.busted).toBe(true);
    expect(result.rollsPlayed).toBe(1);
    expect(result.net).toBe(-10);
  });

  test('tracks the largest fall from a peak', () => {
    const result = run(pass(10), [7, 2, 2]);
    expect(result.net).toBe(-10);
    expect(result.maxDrawdown).toBe(20);
  });
});

describe('simulator against the closed-form house edges (long seeded sessions)', () => {
  const ROLLS = 1_000_000;
  const totals = rollTotals(mulberry32(20260101), ROLLS);

  test('field: edge 1/36 on every roll', () => {
    const result = run(single([{ kind: 'field', amount: 1 }]), totals.slice(0, 200_000), { tableMinimum: 1 });
    expect(-result.net / result.wagered).toBeCloseTo(houseEdge('field'), 2);
  });

  test('pass line without odds: edge 1.41%', () => {
    const result = run(pass(1), totals);
    expect(-result.net / result.wagered).toBeCloseTo(houseEdge('pass'), 2);
  });

  test('place 6 at the table minimum ($18 on a $15 table): edge 1.52%', () => {
    const result = run(single([{ kind: 'place', point: 6, amount: 'minimum' }]), totals, { tableMinimum: 15 });
    expect(-result.net / result.wagered).toBeCloseTo(houseEdge('place6'), 2);
  });

  test('place 4 at $15: edge 6.67%', () => {
    const result = run(single([{ kind: 'place', point: 4, amount: 'minimum' }]), totals, { tableMinimum: 15 });
    expect(-result.net / result.wagered).toBeCloseTo(houseEdge('place4'), 2);
  });

  test('place 4 as a Buy at $100 (no rounding): edge 1.67%', () => {
    const result = run(single([{ kind: 'place', point: 4, amount: 100 }]), totals);
    expect(-result.net / result.wagered).toBeCloseTo(houseEdge('buy4'), 2);
  });

  test("don't pass without odds: edge 1.36%", () => {
    const result = run(dontPass(1), totals);
    expect(-result.net / result.wagered).toBeCloseTo(houseEdge('dontPass'), 2);
  });
});

describe('monte carlo', () => {
  test('is reproducible for the same seed', () => {
    const options = { seed: 7, sessions: 50, rollsPerSession: 100 };
    expect(monteCarlo(pass(10, 'max'), { ...options, tableMinimum: 1 })).toEqual(
      monteCarlo(pass(10, 'max'), { ...options, tableMinimum: 1 }),
    );
  });

  test('a martingale with a small bankroll is ruined often', () => {
    const martingale = single([
      { kind: 'line', line: 'pass', amount: 10, odds: 'none', progression: 'martingale', maxDoublings: 8 },
    ]);
    const result = monteCarlo(martingale, {
      seed: 1,
      sessions: 200,
      rollsPerSession: 200,
      bankroll: 100,
      tableMinimum: 1,
    });
    expect(result.riskOfRuin).toBeGreaterThan(0.2);
  });

  test('every catalog strategy runs without error on a seeded session', () => {
    const totals = rollTotals(mulberry32(3), 300);
    for (const strategy of CATALOG) expect(() => simulate(strategy, totals)).not.toThrow();
  });
});

describe('walk-forward', () => {
  test('a short session cannot give a verdict', () => {
    const result = walkForward(pass(10), [7, 2, 6, 6, 7, 8, 4, 4, 9, 9], { tableMinimum: 1 });
    expect(result.verdict).toBe('insufficient-rolls');
  });

  test('halves the session and reports both segments', () => {
    const totals = rollTotals(mulberry32(9), 400);
    const result = walkForward(pass(10), totals, { tableMinimum: 1 });
    expect(result.inSample.rolls + result.outOfSample.rolls).toBe(400);
  });
});

describe('table minimum rules: line and place bets must be at or above, any seven may be below', () => {
  test('a $10 Pass line bet on a $15 table is refused', () => {
    expect(() => simulate(pass(10), [7])).toThrow(/a Pass line bet cannot be below the table minimum of \$15/);
  });

  test('a $15 Pass line bet on a $15 table is allowed', () => {
    expect(simulate(pass(15), [7]).net).toBe(15);
  });

  test("a Don't Pass bet below the minimum is refused", () => {
    expect(() => simulate(dontPass(10), [7])).toThrow(/a Don't Pass bet cannot be below the table minimum of \$15/);
  });

  test('an explicit Place 6 below the minimum is refused, and the minimum amount is allowed', () => {
    const explicit = single([{ kind: 'place', point: 6, amount: 12 }]);
    expect(() => simulate(explicit, [6])).toThrow(/a Place 6 bet cannot be below the table minimum of \$15/);
    expect(simulate(single([{ kind: 'place', point: 6, amount: 'minimum' }]), [6]).net).toBe(21);
  });

  test('a martingale base below the minimum is refused', () => {
    const martingale = single([
      { kind: 'line', line: 'pass', amount: 5, odds: 'none', progression: 'martingale', maxDoublings: 6 },
    ]);
    expect(() => simulate(martingale, [7])).toThrow(/cannot be below the table minimum/);
  });

  test('Any Seven is allowed below the table minimum: $1 on a seven pays $4', () => {
    expect(simulate(single([{ kind: 'anySeven', amount: 1 }]), [7]).net).toBe(4);
  });

  test('the check follows the table minimum passed in: a $10 Pass bet is fine at a $10 table', () => {
    expect(simulate(pass(10), [7], { tableMinimum: 10 }).net).toBe(10);
  });
});
