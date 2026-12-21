import { houseEdge } from '../../bets/edge';
import { parseStrategy } from '../../bets/strategy';
import { EDGE_MIN_ROLLS, MAX_IDEAS } from './config';
import { fairRolls, fewerSevens } from './__fixtures__/dice';
import { buildEdgeTable, edgeUniverse, judge, type EdgeRow, type HalfResult } from './edge-table';
import { bonferroniZ } from './significance';

const half = (net: number, z: number | null): HalfResult => ({
  rolls: 200,
  net,
  wagered: 1000,
  playerEdge: net / 1000,
  z,
});
const row = (table: ReturnType<typeof buildEdgeTable>, id: string): EdgeRow => {
  if (table.status !== 'ok') throw new Error('table not built');
  const found = table.rows.find((r) => r.id === id);
  if (!found) throw new Error(`no row ${id}`);
  return found;
};

describe('edgeUniverse', () => {
  const withFaces = edgeUniverse({ tableMinimum: 15, hasFaces: true });
  const withoutFaces = edgeUniverse({ tableMinimum: 15, hasFaces: false });

  test('exact-pair hops (21 pairs, two timings) are only tested when faces are known', () => {
    expect(withFaces.length - withoutFaces.length).toBe(42);
    expect(withoutFaces.some((c) => c.strategy.bets[0].kind === 'hopPair')).toBe(false);
  });

  test('every candidate is a valid strategy at the table minimum', () => {
    for (const candidate of withFaces) {
      const result = parseStrategy(candidate.strategy, 15);
      expect(result.ok ? null : `${candidate.id}: ${result.error}`).toBeNull();
    }
  });

  test('ids are unique', () => {
    expect(new Set(withFaces.map((c) => c.id)).size).toBe(withFaces.length);
  });

  test('carries each bet’s fair house edge', () => {
    const edge = (id: string) => withFaces.find((c) => c.id === id)?.fairHouseEdge;
    expect(edge('place-6')).toBeCloseTo(houseEdge('place6'), 10);
    expect(edge('hard-8')).toBeCloseTo(houseEdge('hardEight'), 10);
    expect(edge('hop-easy-6-point-on')).toBeCloseTo(4 / 36, 10);
    expect(edge('hop-3-3-every-roll')).toBeCloseTo(5 / 36, 10);
    expect(edge('pass')).toBeCloseTo(houseEdge('pass'), 10);
  });

  test('a Place 4 at or above the auto-buy threshold is judged as a Buy', () => {
    const at25 = edgeUniverse({ tableMinimum: 25, hasFaces: false }).find((c) => c.id === 'place-4');
    expect(at25?.fairHouseEdge).toBeCloseTo(houseEdge('buy4'), 10);
  });
});

describe('judge', () => {
  const z = 3;
  test('held up needs a first-half gain and a held-out z at the bar', () => {
    expect(judge(half(50, 1), half(80, 3.1), z, 1000)).toBe('held-up');
    expect(judge(half(-50, 1), half(80, 3.1), z, 1000)).toBe('no-edge');
    expect(judge(half(50, 1), half(80, 2.9), z, 1000)).toBe('no-edge');
    expect(judge(half(50, 1), half(80, null), z, 1000)).toBe('no-edge');
  });

  test('too few rolls gives no verdict', () => {
    expect(judge(half(50, 1), half(80, 5), z, EDGE_MIN_ROLLS - 1)).toBe('insufficient-rolls');
  });
});

describe('buildEdgeTable', () => {
  test('needs EDGE_MIN_ROLLS rolls', () => {
    expect(buildEdgeTable(fairRolls(1, EDGE_MIN_ROLLS - 1), { tableMinimum: 15 })).toEqual({
      status: 'insufficient-rolls',
      rolls: EDGE_MIN_ROLLS - 1,
      minRolls: EDGE_MIN_ROLLS,
    });
  });

  test('splits the log in half and counts every bet plus the ideas in the bar', () => {
    const table = buildEdgeTable(fairRolls(2, 720), { tableMinimum: 15 });
    if (table.status !== 'ok') throw new Error('expected a table');
    const size = edgeUniverse({ tableMinimum: 15, hasFaces: true }).length;
    expect(table.splitAt).toBe(360);
    expect(table.tests).toBe(size + MAX_IDEAS);
    expect(table.zRequired).toBeCloseTo(bonferroniZ(size + MAX_IDEAS), 10);
    for (const r of table.rows) expect(r.firstHalf.rolls + r.heldOut.rolls).toBe(720);
  });

  test('rows are sorted by first-half player edge, best first', () => {
    const table = buildEdgeTable(fairRolls(3, 720), { tableMinimum: 15 });
    if (table.status !== 'ok') throw new Error('expected a table');
    const edges = table.rows.map((r) => r.firstHalf.playerEdge ?? -Infinity);
    expect(edges).toEqual([...edges].sort((a, b) => b - a));
  });

  test('fair dice rarely produce any held-up bet (family-wise false alarms near 5% or less)', () => {
    const SESSIONS = 30;
    let flagged = 0;
    for (let seed = 1; seed <= SESSIONS; seed++) {
      const table = buildEdgeTable(fairRolls(1000 + seed, 720), { tableMinimum: 15 });
      if (table.status === 'ok' && table.rows.some((r) => r.verdict === 'held-up')) flagged++;
    }
    expect(flagged).toBeLessThanOrEqual(3);
  });

  test('dice that throw fewer 7s show an edge on Place 6 or 8 that holds up', () => {
    const SESSIONS = 6;
    let detected = 0;
    for (let seed = 1; seed <= SESSIONS; seed++) {
      const table = buildEdgeTable(fewerSevens(seed, 6000, 0.4), { tableMinimum: 15 });
      if (row(table, 'place-6').verdict === 'held-up' || row(table, 'place-8').verdict === 'held-up') detected++;
      // A 7-heavy bet never looks good on these dice.
      expect(row(table, 'dont-pass').verdict).not.toBe('held-up');
    }
    expect(detected).toBeGreaterThanOrEqual(5);
  });
});
