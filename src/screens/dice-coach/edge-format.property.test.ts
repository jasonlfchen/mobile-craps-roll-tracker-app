import { sessionFor } from '@/domain/coach/edge/__fixtures__/sessions';
import { betweenSevens } from '@/domain/coach/edge/patterns';
import { forSeeds } from '@/testUtils/random-sessions';

import { betweenSevensLines } from './edge-format';

/** Sizes up to about 1,500 rolls. Every tenth seed gets 0 to 6 rolls, so logs with no 7 run too. */
const sizeFor = (seed: number) => (seed % 10 === 0 ? seed % 7 : (seed * 53) % 1501);

const reportFor = (seed: number) =>
  betweenSevens(sessionFor(seed, sizeFor(seed)).rolls.map((r) => ({ total: r.total, double: r.double ?? false })));

describe('betweenSevensLines properties', () => {
  test('no lines before the first 7, otherwise one to three, led by 6 or 8', () => {
    let empty = 0;
    forSeeds(200, (seed) => {
      const report = reportFor(seed);
      const lines = betweenSevensLines(report);
      if (report.stretches === 0) {
        empty++;
        expect(lines).toEqual([]);
        return;
      }
      expect(lines.length).toBeGreaterThanOrEqual(1);
      expect(lines.length).toBeLessThanOrEqual(3);
      expect(lines[0].startsWith('6 or 8 before the 7:')).toBe(true);
    });
    expect(empty).toBeGreaterThan(0);
  });
});
