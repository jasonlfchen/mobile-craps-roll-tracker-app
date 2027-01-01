import { findStrategy } from './catalog';
import { runBankroll } from './bankroll';
import type { Strategy } from './strategy';

const field = (amount: number | 'minimum'): Strategy => ({
  id: 't',
  name: 't',
  description: '',
  bets: [{ kind: 'field', amount }],
});
const pass = (amount: number | 'minimum'): Strategy => ({
  id: 't',
  name: 't',
  description: '',
  bets: [{ kind: 'line', line: 'pass', amount, odds: 'none', progression: 'flat', maxDoublings: 0 }],
});

describe('runBankroll', () => {
  test('replays hardway and hop bets from rolls with faces', () => {
    const hard8: Strategy = { id: 't', name: 't', description: '', bets: [{ kind: 'hardway', point: 8, amount: 25 }] };
    // A 2-3 leaves it up, then 4-4 wins Hard 8 at 9:1.
    const rolls = [
      { total: 5, faces: [2, 3] as const, double: false },
      { total: 8, faces: [4, 4] as const, double: true },
    ];
    const run = runBankroll(hard8, rolls, { bankroll: 2000, tableMinimum: 25 });
    expect(run.endingBankroll).toBe(2225);
    expect(run.rollCount).toBe(2);
  });

  test('a hardway on totals alone is refused, since the dice are unknown', () => {
    const hard8: Strategy = { id: 't', name: 't', description: '', bets: [{ kind: 'hardway', point: 8, amount: 25 }] };
    expect(() => runBankroll(hard8, [8, 8], { bankroll: 2000, tableMinimum: 25 })).toThrow(/double/);
  });

  test('a field win adds the payout to the starting bankroll', () => {
    // A 2 on the field pays 2:1, so $15 wins $30.
    const run = runBankroll(field(15), [2], { bankroll: 500, tableMinimum: 15 });
    expect(run.net).toBe(30);
    expect(run.endingBankroll).toBe(530);
    expect(run.series).toEqual([500, 530]);
    expect(run.busted).toBe(false);
    expect(run.bustRoll).toBeNull();
  });

  test('the series ends at the starting bankroll plus the net', () => {
    const totals = [2, 5, 7, 9, 12, 4];
    const run = runBankroll(field(15), totals, { bankroll: 300, tableMinimum: 15 });
    expect(run.series[run.series.length - 1]).toBe(300 + run.net);
    expect(run.series).toHaveLength(totals.length + 1);
  });

  test('a Pass line bet at $25 on a come-out 7 wins $25', () => {
    const run = runBankroll(pass('minimum'), [7], { bankroll: 500, tableMinimum: 25 });
    expect(run.net).toBe(25);
    expect(run.endingBankroll).toBe(525);
  });

  test('a catalog strategy runs against the bankroll it is given', () => {
    const run = runBankroll(findStrategy('pass-max-odds')!, [7], { bankroll: 500, tableMinimum: 15 });
    expect(run.endingBankroll).toBe(515);
  });

  test('a bust stops play, reports the roll, and never shows a negative bankroll', () => {
    // $20 bankroll, $15 on the field. Roll 2 loses $15 (5 leaves $5), then roll 2 loses again: out.
    const run = runBankroll(field(15), [5, 5, 7, 7], { bankroll: 20, tableMinimum: 15 });
    expect(run.busted).toBe(true);
    expect(run.bustRoll).toBe(2);
    expect(run.rollsPlayed).toBe(2);
    expect(run.net).toBe(-30);
    expect(run.endingBankroll).toBe(0);
    expect(run.lowPoint).toBe(0);
    expect(run.series).toEqual([20, 5, 0, 0, 0]);
  });

  test('after a bust the series stays at zero', () => {
    const run = runBankroll(field(15), [5, 5, 2, 2, 2], { bankroll: 20, tableMinimum: 15 });
    expect(run.series.slice(2)).toEqual([0, 0, 0, 0]);
  });

  test('an open line bet at the end of the session is neither won nor lost', () => {
    // A come-out 4 sets a point and stays open; the session ends before it resolves.
    const run = runBankroll(pass(15), [4], { bankroll: 500, tableMinimum: 15 });
    expect(run.net).toBe(0);
    expect(run.endingBankroll).toBe(500);
    expect(run.wagered).toBe(0);
  });

  test('a starting bankroll below the table minimum gives a warning', () => {
    expect(runBankroll(field(15), [7], { bankroll: 10, tableMinimum: 15 }).warning).toMatch(/\$15 table minimum/);
    expect(runBankroll(field(15), [7], { bankroll: 500, tableMinimum: 15 }).warning).toBeNull();
  });

  test('a $15 table minimum gives no warning at $15 but warns at $14', () => {
    expect(runBankroll(field(15), [7], { bankroll: 15, tableMinimum: 15 }).warning).toBeNull();
    expect(runBankroll(field(15), [7], { bankroll: 14, tableMinimum: 15 }).warning).toMatch(/\$15 table minimum/);
  });

  test('tracks the lowest point and the largest drawdown', () => {
    // $500, then down $15 to $485, down $15 to $470, up $30 to $500.
    const run = runBankroll(field(15), [5, 5, 2], { bankroll: 500, tableMinimum: 15 });
    expect(run.lowPoint).toBe(470);
    expect(run.peak).toBe(500);
    expect(run.endingBankroll).toBe(500);
    expect(run.maxDrawdown).toBe(30);
  });

  test('with no rolls the bankroll is unchanged', () => {
    const run = runBankroll(field(15), [], { bankroll: 500, tableMinimum: 15 });
    expect(run.series).toEqual([500]);
    expect(run.rollCount).toBe(0);
    expect(run.endingBankroll).toBe(500);
  });
});
