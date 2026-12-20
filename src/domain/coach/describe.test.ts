import { findNotableRolls, type RollInput } from './findings';
import { describeFindings, describeReport } from './describe';

const ON_PAR_RATIOS = {
  sevenCount: 6,
  srr: { observed: 6, expected: 6, status: 'on-par' as const },
  bsr: { observed: 4, expected: 4, status: 'on-par' as const },
};

const fromTotals = (totals: readonly number[]): RollInput[] => totals.map((total) => ({ total, hardWay: null }));

describe('describeReport', () => {
  test('insufficient rolls says how many there are and what the minimum is', () => {
    const report = findNotableRolls(fromTotals([7, 7]));
    expect(describeReport(report)).toEqual({
      summary: '2 of 36 rolls so far. The recap starts at 36 rolls.',
      lines: [],
    });
  });

  test('an ok report with no findings says nothing stood out', () => {
    expect(describeReport({ status: 'ok', rollCount: 36, ratios: ON_PAR_RATIOS, findings: [] })).toEqual({
      summary: 'Nothing stood out in 36 rolls.',
      lines: [],
    });
  });

  test('all sevens lists the seven and both session ratios as plain lines', () => {
    const report = findNotableRolls(fromTotals(Array(36).fill(7)));
    const { summary, lines } = describeReport(report);
    expect(summary).toBe('Worth a look in 36 rolls:');
    expect(lines).toEqual([
      '7 ran above: 36 rolls, 6.0 expected',
      'SRR 1.00 against a probable 6 (below)',
      'BSR 0.00 against a probable 4 (below)',
    ]);
  });
});

describe('describeFindings', () => {
  test('a session ratio with no sevens yet is shown without a value', () => {
    const totals = Array.from({ length: 36 }, (_, i) => (i % 2 === 0 ? 6 : 8));
    const report = findNotableRolls(fromTotals(totals));
    if (report.status !== 'ok') throw new Error('expected ok');
    const lines = describeFindings(report.findings);
    expect(lines).toContain('SRR: no sevens yet, probable 6');
  });
});
