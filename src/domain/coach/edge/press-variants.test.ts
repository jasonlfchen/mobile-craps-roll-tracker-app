import { parseStrategy } from '../../bets/strategy';
import { fairRolls, fewerSevens } from './__fixtures__/dice';
import { buildPressVariants } from './press-variants';
import { replayProfit } from './replay';

const TABLE = 25;

describe('buildPressVariants', () => {
  const rolls = fairRolls(3, 700);
  const report = buildPressVariants(rolls, TABLE)!;

  test('needs the edge table minimum of rolls', () => {
    expect(buildPressVariants(fairRolls(3, 359), TABLE)).toBeNull();
    expect(report.splitAt).toBe(350);
  });

  test('every Place bet and group takes four styles and every hardway three: 48 variants, each a valid strategy', () => {
    expect(report.rows).toHaveLength(48);
    expect(new Set(report.rows.map((row) => row.id)).size).toBe(48);
    for (const row of report.rows) expect(parseStrategy(row.strategy, TABLE).ok).toBe(true);
  });

  test('rows are ordered by first-half profit', () => {
    const profits = report.rows.map((row) => row.firstHalf.profit);
    expect(profits).toEqual([...profits].sort((a, b) => b - a));
  });

  test('the flat comparison is the unpressed bet replayed on each half', () => {
    const row = report.rows.find((r) => r.id === 'place-6:full-2')!;
    const flat = {
      id: 'f',
      name: 'f',
      description: '',
      bets: [{ kind: 'place' as const, point: 6 as const, amount: 'minimum' as const, when: 'pointOn' as const }],
    };
    expect(row.flatFirstHalf).toEqual(replayProfit(flat, rolls.slice(0, 350), TABLE));
    expect(row.flatHeldOut).toEqual(replayProfit(flat, rolls.slice(350), TABLE));
  });

  test('a group presses as one and a regression starts each number at double', () => {
    const group = report.rows.find((r) => r.id === 'six-eight:full-2')!;
    expect(group.strategy.bets).toEqual([
      { kind: 'place', point: 6, amount: 'minimum', presses: 2, pressScope: 'group', when: 'pointOn' },
      { kind: 'place', point: 8, amount: 'minimum', presses: 2, pressScope: 'group', when: 'pointOn' },
    ]);
    const regress = report.rows.find((r) => r.id === 'place-6:regress')!;
    expect(regress.strategy.bets).toEqual([
      { kind: 'place', point: 6, amount: 60, presses: 1, regressTo: 'minimum', when: 'pointOn' },
    ]);
  });
});

describe('pressing on biased and fair dice', () => {
  const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);

  test('on dice that throw fewer 7s, pressing the 6 and 8 out-earns flat on the held-out half in most sessions', () => {
    const wins = SEEDS.filter((seed) => {
      const row = buildPressVariants(fewerSevens(seed, 700, 0.5), TABLE)!.rows.find(
        (r) => r.id === 'six-eight:full-2',
      )!;
      return row.heldOut.profit > row.flatHeldOut.profit;
    }).length;
    expect(wins).toBeGreaterThanOrEqual(16);
  });

  test('on fair dice the best first-half press does not keep beating flat on the held-out half', () => {
    let wins = 0;
    let gain = 0;
    for (const seed of SEEDS) {
      const top = buildPressVariants(fairRolls(seed, 700), TABLE)!.rows[0];
      if (top.heldOut.profit > top.flatHeldOut.profit) wins += 1;
      gain += top.heldOut.profit - top.flatHeldOut.profit;
    }
    expect(wins).toBeLessThanOrEqual(10);
    expect(gain / SEEDS.length).toBeLessThan(0);
  });
});
