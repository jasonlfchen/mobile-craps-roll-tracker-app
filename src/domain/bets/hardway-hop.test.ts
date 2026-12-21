import type { Face } from '../dice';
import { houseEdge } from './edge';
import { hopCombos } from './hops';
import { simulate, type SimOptions, type SimRoll } from './simulate';
import { parseStrategy, type Strategy, type StrategyBet } from './strategy';

const run = (strategy: Strategy, rolls: readonly SimRoll[], options: SimOptions = {}) =>
  simulate(strategy, rolls, { tableMinimum: 1, ...options });

const single = (bets: StrategyBet[]): Strategy => ({ id: 't', name: 't', description: '', bets });
const dice = (a: Face, b: Face): SimRoll => ({ total: a + b, faces: [a, b] });

/** Every ordered outcome of two dice, once each: an exact one-roll expectation. */
const FACES: Face[] = [1, 2, 3, 4, 5, 6];
const ALL_ROLLS: SimRoll[] = FACES.flatMap((a) => FACES.map((b) => dice(a, b)));

describe('hopCombos', () => {
  test('easy 6 is 1-5 and 2-4; hard 6 is 3-3', () => {
    expect(hopCombos(6, 'easy')).toEqual([
      [1, 5],
      [2, 4],
    ]);
    expect(hopCombos(6, 'hard')).toEqual([[3, 3]]);
  });

  test('there is no hard 7 and no easy 2', () => {
    expect(hopCombos(7, 'hard')).toEqual([]);
    expect(hopCombos(2, 'easy')).toEqual([]);
  });
});

describe('hardway bets', () => {
  const hard6 = single([{ kind: 'hardway', point: 6, amount: 10 }]);

  test('wins 9:1 on 3-3, loses on the easy 6 or a 7, and ignores other rolls', () => {
    expect(run(hard6, [dice(3, 3)]).net).toBe(90);
    expect(run(hard6, [dice(2, 4)]).net).toBe(-10);
    expect(run(hard6, [dice(3, 4)]).net).toBe(-10);
    expect(run(hard6, [dice(2, 3)])).toMatchObject({ net: 0, wagered: 0 });
  });

  test('hard 4 pays 7:1', () => {
    expect(run(single([{ kind: 'hardway', point: 4, amount: 10 }]), [dice(2, 2)]).net).toBe(70);
  });

  test('works from a double flag when faces are not known', () => {
    expect(run(hard6, [{ total: 6, double: true }]).net).toBe(90);
  });

  test('a hardway below the table minimum is refused', () => {
    expect(() => simulate(single([{ kind: 'hardway', point: 6, amount: 5 }]), [dice(3, 3)])).toThrow(
      /a Hard 6 bet cannot be below the table minimum of \$15/,
    );
  });
});

describe('hop bets by total', () => {
  test('easy 6 bets each pair: the winning pair pays 15:1 and the other loses', () => {
    const easy6 = single([{ kind: 'hop', total: 6, way: 'easy', amount: 1 }]);
    expect(run(easy6, [dice(1, 5)])).toMatchObject({ net: 14, wagered: 2 });
    expect(run(easy6, [dice(3, 3)])).toMatchObject({ net: -2, wagered: 2 });
    expect(run(easy6, [dice(4, 4)]).net).toBe(-2);
  });

  test('hard 6 pays 30:1 on 3-3 only', () => {
    const hard6 = single([{ kind: 'hop', total: 6, way: 'hard', amount: 1 }]);
    expect(run(hard6, [dice(3, 3)]).net).toBe(30);
    expect(run(hard6, [dice(2, 4)]).net).toBe(-1);
  });

  test('a pointOn hop is not bet on the come-out', () => {
    const easy8 = single([{ kind: 'hop', total: 8, way: 'easy', amount: 1, when: 'pointOn' }]);
    // The come-out 2-4 sets the point (no hop bet); then 3-5 with the point on wins.
    expect(run(easy8, [dice(2, 4), dice(3, 5)])).toMatchObject({ net: 14, wagered: 2 });
  });

  test('needs to know whether each roll was a double', () => {
    expect(() => run(single([{ kind: 'hop', total: 6, way: 'easy', amount: 1 }]), [{ total: 6 }])).toThrow(
      /need to know whether each roll was a double/,
    );
  });

  test('a hop may be below the table minimum', () => {
    expect(simulate(single([{ kind: 'hop', total: 6, way: 'easy', amount: 1 }]), [dice(1, 5)]).net).toBe(14);
  });
});

describe('hop bets on an exact pair', () => {
  test('pays 15:1 on the pair in either order', () => {
    const pair = single([{ kind: 'hopPair', faces: [2, 4], amount: 1 }]);
    expect(run(pair, [dice(4, 2)]).net).toBe(15);
    expect(run(pair, [dice(1, 5)]).net).toBe(-1);
  });

  test('a double pair pays 30:1', () => {
    expect(run(single([{ kind: 'hopPair', faces: [3, 3], amount: 1 }]), [dice(3, 3)]).net).toBe(30);
  });

  test('needs the faces of every roll', () => {
    const pair = single([{ kind: 'hopPair', faces: [2, 4], amount: 1 }]);
    expect(() => run(pair, [{ total: 6, double: false }])).toThrow(/needs the dice faces/);
  });
});

describe('exact house edges over every dice outcome', () => {
  const edgeOf = (bet: StrategyBet) => {
    const result = run(single([bet]), ALL_ROLLS);
    return -result.net / result.wagered;
  };

  test('hops match the closed form', () => {
    expect(edgeOf({ kind: 'hop', total: 6, way: 'easy', amount: 1 })).toBeCloseTo(houseEdge('hopEasy'), 10);
    expect(edgeOf({ kind: 'hop', total: 9, way: 'easy', amount: 1 })).toBeCloseTo(houseEdge('hopEasy'), 10);
    expect(edgeOf({ kind: 'hop', total: 6, way: 'hard', amount: 1 })).toBeCloseTo(houseEdge('hopHard'), 10);
    expect(edgeOf({ kind: 'hopPair', faces: [2, 4], amount: 1 })).toBeCloseTo(houseEdge('hopEasy'), 10);
    expect(edgeOf({ kind: 'hopPair', faces: [5, 5], amount: 1 })).toBeCloseTo(houseEdge('hopHard'), 10);
  });

  test('hardways match the closed form', () => {
    expect(edgeOf({ kind: 'hardway', point: 6, amount: 1 })).toBeCloseTo(houseEdge('hardSix'), 10);
    expect(edgeOf({ kind: 'hardway', point: 8, amount: 1 })).toBeCloseTo(houseEdge('hardEight'), 10);
    expect(edgeOf({ kind: 'hardway', point: 4, amount: 1 })).toBeCloseTo(houseEdge('hardFour'), 10);
    expect(edgeOf({ kind: 'hardway', point: 10, amount: 1 })).toBeCloseTo(houseEdge('hardTen'), 10);
  });

  test('the closed forms are 11.11% for an easy hop and 13.89% for a hard hop', () => {
    expect(houseEdge('hopEasy')).toBeCloseTo(4 / 36, 10);
    expect(houseEdge('hopHard')).toBeCloseTo(5 / 36, 10);
  });
});

describe('parseStrategy for hardways and hops', () => {
  const strategy = (...bets: Record<string, unknown>[]) => ({ id: 's', name: 'S', description: '', bets });
  const error = (input: unknown, tableMinimum = 15) => {
    const result = parseStrategy(input, tableMinimum);
    return result.ok ? null : result.error;
  };

  test('accepts each new kind', () => {
    expect(error(strategy({ kind: 'hardway', point: 8, amount: 'minimum', when: 'pointOn' }))).toBeNull();
    expect(error(strategy({ kind: 'hop', total: 6, way: 'easy', amount: 1, when: 'pointOn' }))).toBeNull();
    expect(error(strategy({ kind: 'hopPair', faces: [5, 3], amount: 1 }))).toBeNull();
  });

  test('stores a pair lowest face first', () => {
    const result = parseStrategy(strategy({ kind: 'hopPair', faces: [5, 3], amount: 1 }));
    expect(result.ok && result.strategy.bets[0]).toEqual({ kind: 'hopPair', faces: [3, 5], amount: 1 });
  });

  test('refuses hops that do not exist and bad faces', () => {
    expect(error(strategy({ kind: 'hop', total: 7, way: 'hard', amount: 1 }))).toMatch(
      /no hard hop exists for total 7/,
    );
    expect(error(strategy({ kind: 'hop', total: 2, way: 'easy', amount: 1 }))).toMatch(
      /no easy hop exists for total 2/,
    );
    expect(error(strategy({ kind: 'hopPair', faces: [0, 7], amount: 1 }))).toMatch(/faces must be two whole numbers/);
    expect(error(strategy({ kind: 'hardway', point: 5, amount: 15 }))).toMatch(/point must be 4, 6, 8 or 10/);
  });

  test('refuses the same hop twice, including a pair written in the other order', () => {
    const hop = { kind: 'hop', total: 6, way: 'easy', amount: 1 };
    expect(error(strategy(hop, hop))).toMatch(/only one easy hop 6 bet is allowed/);
    const a = { kind: 'hopPair', faces: [2, 4], amount: 1 };
    const b = { kind: 'hopPair', faces: [4, 2], amount: 1 };
    expect(error(strategy(a, b))).toMatch(/only one hop 2-4 bet is allowed/);
  });

  test('a hardway below the minimum is refused; a hop below it is allowed', () => {
    expect(error(strategy({ kind: 'hardway', point: 6, amount: 5 }))).toMatch(/Hard 6 bet cannot be below/);
    expect(error(strategy({ kind: 'hop', total: 6, way: 'easy', amount: 1 }))).toBeNull();
  });
});
