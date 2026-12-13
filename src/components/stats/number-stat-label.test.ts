import { BONETRACKER_TOTALS } from '@/domain/__fixtures__/bonetracker-rolls';
import { computeNumberStats, type NumberStat } from '@/domain/number-stats';

import { numberStatLabel, totalsLabel } from './number-stat-label';

const rows = computeNumberStats(BONETRACKER_TOTALS);
const row = (total: number): NumberStat => rows.find((r) => r.total === total)!;

describe('numberStatLabel', () => {
  test('starts with a stable "Number N," prefix', () => {
    expect(numberStatLabel(row(7))).toMatch(/^Number 7,/);
    expect(numberStatLabel(row(10))).toMatch(/^Number 10,/);
  });

  test('a 7 over 142 rolls reads in full, with the binomial range', () => {
    expect(numberStatLabel(row(7))).toBe(
      'Number 7, tossed 26, probable 23.7, difference plus 2.3, range 14.8 to 32.5, within range',
    );
  });

  test('spells out minus, so a negative difference is not read as a dash', () => {
    // 8 was tossed 12 times against 19.7 probable.
    expect(numberStatLabel(row(8))).toContain('difference minus 7.7');
  });

  test('says above range or below range for a flagged number', () => {
    // 142 sevens: 7 is far above its range and 2 (never tossed) is far below.
    const flagged = computeNumberStats(Array(142).fill(7));
    expect(numberStatLabel(flagged.find((r) => r.total === 7)!)).toMatch(/above range$/);
    expect(numberStatLabel(flagged.find((r) => r.total === 2)!)).toMatch(/below range$/);
  });

  test('a zero difference reads as plus 0.0, not minus 0.0', () => {
    const zero: NumberStat = { ...row(7), difference: -0.01 };
    expect(numberStatLabel(zero)).toContain('difference plus 0.0');
  });
});

describe('totalsLabel', () => {
  test('gives the roll count for tossed and probable', () => {
    expect(totalsLabel(142)).toBe('Total, 142 rolls tossed, 142 probable');
  });

  test('is singular for one roll', () => {
    expect(totalsLabel(1)).toBe('Total, 1 roll tossed, 1 probable');
  });
});
