import {
  AUGUST_2025,
  JULY_2025,
  OCTOBER_2025,
  SEPTEMBER_2025,
  type SampleSession,
} from './__fixtures__/bonetracker-sessions';
import {
  diceInfluence,
  influenceLabel,
  INFLUENCE_SIGNAL_P,
  MIN_INFLUENCE_ROLLS,
  POSSIBLE_INFLUENCE_P,
} from './dice-influence';

const toRolls = (session: SampleSession) => session.rolls.map(([leftDie, rightDie]) => ({ leftDie, rightDie }));

describe('influenceLabel', () => {
  test('the lines are pinned: below .05 is a signal, below .10 is possible, the rest is random', () => {
    expect(INFLUENCE_SIGNAL_P).toBe(0.05);
    expect(POSSIBLE_INFLUENCE_P).toBe(0.1);
    expect(influenceLabel(0.049)).toBe('influence');
    expect(influenceLabel(0.05)).toBe('possible');
    expect(influenceLabel(0.099)).toBe('possible');
    expect(influenceLabel(0.1)).toBe('random');
    expect(influenceLabel(0.5)).toBe('random');
  });
});

describe('diceInfluence', () => {
  test('under 180 rolls the test is not run', () => {
    const rolls = toRolls(JULY_2025).slice(0, MIN_INFLUENCE_ROLLS - 1);
    expect(diceInfluence(rolls)).toEqual({ status: 'too-few-rolls', rollCount: 179, minRolls: 180 });
  });

  test('at 180 rolls the test runs', () => {
    const result = diceInfluence(toRolls(JULY_2025).slice(0, MIN_INFLUENCE_ROLLS));
    expect(result.status).toBe('ok');
  });

  test('July: the side-agnostic test flags a signal the ordered test does not', () => {
    const r = diceInfluence(toRolls(JULY_2025));
    if (r.status !== 'ok') throw new Error('expected ok');
    expect(r.rollCount).toBe(738);
    expect(r.df).toBe(20);
    expect(r.p).toBeCloseTo(0.044, 3);
    expect(r.label).toBe('influence');
    expect(r.ordered.df).toBe(35);
    expect(r.ordered.p).toBeCloseTo(0.23, 2);
  });

  test('October: consistent with random on the headline test', () => {
    const r = diceInfluence(toRolls(OCTOBER_2025));
    if (r.status !== 'ok') throw new Error('expected ok');
    expect(r.p).toBeCloseTo(0.172, 3);
    expect(r.label).toBe('random');
  });

  test('September: a possible influence under the .10 line', () => {
    const r = diceInfluence(toRolls(SEPTEMBER_2025));
    if (r.status !== 'ok') throw new Error('expected ok');
    expect(r.p).toBeCloseTo(0.095, 3);
    expect(r.label).toBe('possible');
  });

  test('the ordered cross-check matches the workbook TossStats N35 for August, September and October', () => {
    // Sheet values from CHITEST over the 36 ordered combinations: Aug .0553, Sep .0603, Oct .0538.
    const aug = diceInfluence(toRolls(AUGUST_2025));
    const sep = diceInfluence(toRolls(SEPTEMBER_2025));
    const oct = diceInfluence(toRolls(OCTOBER_2025));
    if (aug.status !== 'ok' || sep.status !== 'ok' || oct.status !== 'ok') throw new Error('expected ok');
    expect(aug.ordered.p).toBeCloseTo(0.0553, 3);
    expect(sep.ordered.p).toBeCloseTo(0.0603, 3);
    expect(oct.ordered.p).toBeCloseTo(0.0538, 3);
  });

  test('cells list every side-agnostic outcome with its expected count', () => {
    const r = diceInfluence(toRolls(JULY_2025));
    if (r.status !== 'ok') throw new Error('expected ok');
    expect(r.cells).toHaveLength(21);
    expect(r.cells.reduce((sum, c) => sum + c.observed, 0)).toBe(738);
    expect(r.cells.reduce((sum, c) => sum + c.expected, 0)).toBeCloseTo(738, 6);
    const double = r.cells.find((c) => c.key === '3-3');
    expect(double?.expected).toBeCloseTo(738 / 36, 10);
  });
});
