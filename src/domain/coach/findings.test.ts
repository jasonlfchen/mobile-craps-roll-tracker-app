import { waysToRoll } from '../number-stats';
import type { RollInput } from './findings';
import { findNotableRolls, MIN_ROLLS } from './findings';

const roll = (total: number): RollInput => ({ total, hardWay: null });
const fromTotals = (totals: readonly number[]): RollInput[] => totals.map(roll);

/** Each total appears exactly as often as its dice combinations: the expected distribution. */
function uniformRolls(): RollInput[] {
  const totals = Array.from({ length: 11 }, (_, i) => i + 2).flatMap((t) => Array(waysToRoll(t)).fill(t));
  return fromTotals(totals);
}

describe('findNotableRolls', () => {
  test('returns insufficient-rolls for an empty session', () => {
    const report = findNotableRolls([]);
    expect(report).toEqual({ status: 'insufficient-rolls', rollCount: 0, minRolls: MIN_ROLLS });
  });

  test('returns insufficient-rolls just below the floor', () => {
    const report = findNotableRolls(fromTotals(Array(MIN_ROLLS - 1).fill(7)));
    expect(report.status).toBe('insufficient-rolls');
  });

  test('all sevens at 36 rolls yields exactly one finding, the seven running hot', () => {
    const report = findNotableRolls(fromTotals(Array(36).fill(7)));
    expect(report.status).toBe('ok');
    if (report.status !== 'ok') return;

    expect(report.findings).toHaveLength(1);
    const [top] = report.findings;
    expect(top.key).toBe('number:7');
    expect(top.direction).toBe('above');
    expect(top.observed).toBe(36);
    expect(top.expected).toBeCloseTo(6, 10);
    expect(top.z).toBeGreaterThan(12);
  });

  test('all sevens over 100 rolls still yields exactly one finding', () => {
    const report = findNotableRolls(fromTotals(Array(100).fill(7)));
    if (report.status !== 'ok') throw new Error('expected ok');
    expect(report.findings.map((f) => f.key)).toEqual(['number:7']);
  });

  test('the expected distribution yields no findings', () => {
    const report = findNotableRolls(uniformRolls());
    expect(report).toEqual({ status: 'ok', rollCount: 36, findings: [] });
  });

  test('a total is not eligible until its expected count reaches the minimum', () => {
    // 12 has one dice combination, so 100 rolls give an expected count of about 2.8, below the minimum of 5.
    // Ten 12s would clear the z threshold on their own, so the gate is what keeps it out.
    const totals = [...Array(10).fill(12), ...Array(90).fill(7)];
    const report = findNotableRolls(fromTotals(totals));
    if (report.status !== 'ok') throw new Error('expected ok');
    expect(report.findings.some((f) => f.key === 'number:12')).toBe(false);
  });

  test('a session-level finding is not reported alongside a subject finding', () => {
    const report = findNotableRolls(fromTotals(Array(36).fill(7)));
    if (report.status !== 'ok') throw new Error('expected ok');
    expect(report.findings.some((f) => f.kind === 'session')).toBe(false);
  });

  test('output is deterministic for the same input', () => {
    const rolls = fromTotals(Array(36).fill(7));
    expect(findNotableRolls(rolls)).toEqual(findNotableRolls(rolls));
  });
});
