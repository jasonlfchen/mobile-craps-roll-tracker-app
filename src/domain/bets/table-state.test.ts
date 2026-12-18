import { nextTableState, replayTable, type RollOutcome } from './table-state';
import { STANDARD_RULES, type TableRules } from './rules';

const outcomes = (totals: number[], rules?: TableRules): RollOutcome[] =>
  replayTable(totals, rules).map((step) => step.outcome);

describe('come-out rolls (standard rules)', () => {
  test('7 and 11 are naturals', () => {
    expect(outcomes([7, 11])).toEqual(['natural', 'natural']);
  });

  test('2, 3 and 12 are craps', () => {
    expect(outcomes([2, 3, 12])).toEqual(['craps', 'craps', 'craps']);
  });

  test('4, 5, 6, 8, 9 and 10 set the point (each on its own come-out)', () => {
    expect([4, 5, 6, 8, 9, 10].map((t) => outcomes([t])[0])).toEqual(Array(6).fill('point-set'));
  });

  test('a come-out point sets the state to that point', () => {
    expect(replayTable([6])[0].stateAfter).toEqual({ phase: 'point', point: 6 });
  });
});

describe('while a point is on', () => {
  test('a 7 before the point is a seven-out, back to come-out', () => {
    const [, seven] = replayTable([6, 7]);
    expect(seven.outcome).toBe('seven-out');
    expect(seven.stateAfter).toEqual({ phase: 'come-out' });
  });

  test('the point number again is point-made, back to come-out', () => {
    const [, made] = replayTable([6, 6]);
    expect(made.outcome).toBe('point-made');
    expect(made.stateAfter).toEqual({ phase: 'come-out' });
  });

  test('other numbers are neutral and the point stays on', () => {
    const steps = replayTable([6, 8, 11, 12, 2, 3]);
    expect(steps.slice(1).map((s) => s.outcome)).toEqual(Array(5).fill('neutral'));
    expect(steps.every((s) => s.stateAfter.phase === 'point' && s.stateAfter.point === 6)).toBe(true);
  });

  test('a point can be set again after a seven-out', () => {
    expect(outcomes([4, 7, 5])).toEqual(['point-set', 'seven-out', 'point-set']);
  });

  test('a point can be set again after a point is made', () => {
    expect(outcomes([4, 4, 9])).toEqual(['point-set', 'point-made', 'point-set']);
  });
});

describe('state for the next roll', () => {
  test('an empty sequence is come-out', () => {
    expect(nextTableState([])).toEqual({ phase: 'come-out' });
  });

  test('after a point is set, the next roll is thrown into that point', () => {
    expect(nextTableState([8])).toEqual({ phase: 'point', point: 8 });
  });
});

describe('editing an earlier roll changes everything after it', () => {
  test('6, 7 (seven-out), 6 becomes a point set again', () => {
    expect(outcomes([6, 7, 6])).toEqual(['point-set', 'seven-out', 'point-set']);
  });

  test('changing the 7 to a 4 keeps the point on, so the next 6 makes it', () => {
    expect(outcomes([6, 4, 6])).toEqual(['point-set', 'neutral', 'point-made']);
  });
});

describe('crapless rules', () => {
  // Defined here only to prove the state machine reads its rules. Not shipped.
  const CRAPLESS: TableRules = {
    naturals: [7],
    craps: [],
    points: [2, 3, 4, 5, 6, 8, 9, 10, 11, 12],
    comeOutPushes: [],
  };

  test('only a 7 is a natural on the come-out', () => {
    expect([7, 11, 2, 12].map((t) => outcomes([t], CRAPLESS)[0])).toEqual([
      'natural',
      'point-set',
      'point-set',
      'point-set',
    ]);
  });

  test('11 and 12 set a point instead of losing', () => {
    expect(replayTable([11], CRAPLESS)[0].stateAfter).toEqual({ phase: 'point', point: 11 });
  });

  test('a 7 still ends a point', () => {
    expect(outcomes([12, 7], CRAPLESS)).toEqual(['point-set', 'seven-out']);
  });

  test('the standard rules are unchanged by the crapless object', () => {
    expect(STANDARD_RULES.craps).toEqual([2, 3, 12]);
  });
});

describe("owner's example sequence", () => {
  test('7, 3, 6, 4, 7, 11, 8, 8, 12 gives the colors and states the owner described', () => {
    const steps = replayTable([7, 3, 6, 4, 7, 11, 8, 8, 12]);
    expect(steps.map((s) => s.outcome)).toEqual([
      'natural', // green
      'craps', // red
      'point-set', // white, Point: 6
      'neutral', // white, Point: 6
      'seven-out', // red, back to Come-out
      'natural', // green
      'point-set', // white, Point: 8
      'point-made', // green, back to Come-out
      'craps', // red
    ]);
    expect(steps[2].stateAfter).toEqual({ phase: 'point', point: 6 });
    expect(steps[3].stateAfter).toEqual({ phase: 'point', point: 6 });
    expect(steps[4].stateAfter).toEqual({ phase: 'come-out' });
  });
});
