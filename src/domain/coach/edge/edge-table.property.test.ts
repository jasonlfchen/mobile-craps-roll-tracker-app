import { mulberry32 } from '../../bets/random';
import { parseStrategy } from '../../bets/strategy';
import { forSeeds } from '@/testUtils/random-sessions';
import { EDGE_MIN_ROLLS, MAX_IDEAS } from './config';
import { sessionFor, swapHalf } from './__fixtures__/sessions';
import {
  buildEdgeTable,
  edgeUniverse,
  fairEdgeOfBet,
  judge,
  requiredZ,
  type EdgeRow,
  type HalfResult,
} from './edge-table';

/**
 * Each table plays about 100 bets on up to 1,500 rolls (about 35 ms), and the half-swap test builds two
 * more per seed. 40 seeds keep the file to a few seconds; 100 took over 30.
 */
const SEEDS = 40;

type OkTable = Extract<ReturnType<typeof buildEdgeTable>, { status: 'ok' }>;

const built = new Map<number, { session: ReturnType<typeof sessionFor>; table: ReturnType<typeof buildEdgeTable> }>();

/** The session and table for a seed, built once and shared by every test. */
const tableFor = (seed: number) => {
  let entry = built.get(seed);
  if (!entry) {
    const session = sessionFor(seed);
    entry = { session, table: buildEdgeTable(session.rolls, { tableMinimum: session.tableMinimum }) };
    built.set(seed, entry);
  }
  return entry;
};

/** Runs `check` on the seeds whose session is long enough for a table. */
const forTables = (check: (table: OkTable, seed: number) => void) =>
  forSeeds(SEEDS, (seed) => {
    const { table } = tableFor(seed);
    if (table.status === 'ok') check(table, seed);
  });

const byId = (rows: readonly EdgeRow[]) => new Map(rows.map((r) => [r.id, r]));

describe('buildEdgeTable properties', () => {
  test('builds a table exactly from EDGE_MIN_ROLLS rolls, and says how many it needs below that', () => {
    let below = 0;
    forSeeds(SEEDS, (seed) => {
      const { session, table } = tableFor(seed);
      const n = session.rolls.length;
      expect(table.status).toBe(n >= EDGE_MIN_ROLLS ? 'ok' : 'insufficient-rolls');
      if (table.status === 'insufficient-rolls') {
        below++;
        expect(table).toEqual({ status: 'insufficient-rolls', rolls: n, minRolls: EDGE_MIN_ROLLS });
      }
    });
    // The sizes must reach both branches.
    expect(below).toBeGreaterThan(0);
    expect(below).toBeLessThan(SEEDS);
  });

  test('splits at half the log, rounded down, and each half plays all of its rolls', () => {
    forTables((table) => {
      // Written out rather than read from splitPoint, so a change to splitPoint fails here.
      expect(table.splitAt).toBe(Math.floor(table.rolls / 2));
      for (const r of table.rows) {
        expect(r.firstHalf.rolls).toBe(table.splitAt);
        expect(r.heldOut.rolls).toBe(table.rolls - table.splitAt);
      }
    });
  });

  test('the bar counts every bet plus the ideas', () => {
    forTables((table) => {
      expect(table.tests).toBe(table.rows.length + MAX_IDEAS);
      expect(table.zRequired).toBe(requiredZ(table.rows.length));
    });
  });

  test('tests the whole universe once, with unique ids and valid strategies', () => {
    forSeeds(SEEDS, (seed) => {
      const { session, table } = tableFor(seed);
      if (table.status !== 'ok') return;
      const universe = edgeUniverse({ tableMinimum: session.tableMinimum, hasFaces: session.hasFaces });
      expect(table.rows.map((r) => r.id).sort()).toEqual(universe.map((c) => c.id).sort());
      for (const r of table.rows) expect(parseStrategy(r.strategy, session.tableMinimum).ok).toBe(true);
    });
  });

  test('rows are sorted by first-half player edge, best first, with no-bet rows last', () => {
    forTables((table) => {
      const edges = table.rows.map((r) => r.firstHalf.playerEdge ?? -Infinity);
      for (let i = 1; i < edges.length; i++) expect(edges[i]).toBeLessThanOrEqual(edges[i - 1]);
    });
  });

  test('player edge is net over wagered, and the fair house edge depends only on the bet and table', () => {
    forSeeds(SEEDS, (seed) => {
      const { session, table } = tableFor(seed);
      if (table.status !== 'ok') return;
      for (const r of table.rows) {
        for (const h of [r.firstHalf, r.heldOut]) {
          expect(h.playerEdge).toBe(h.wagered > 0 ? h.net / h.wagered : null);
        }
        expect(r.fairHouseEdge).toBe(fairEdgeOfBet(r.strategy.bets[0], session.tableMinimum));
      }
    });
  });

  test('held up exactly when ahead on the first half and the held-out z reaches the bar', () => {
    let held = 0;
    forTables((table) => {
      for (const r of table.rows) {
        const passes = r.firstHalf.net > 0 && r.heldOut.z !== null && r.heldOut.z >= table.zRequired;
        expect(r.verdict).toBe(passes ? 'held-up' : 'no-edge');
        if (passes) held++;
      }
    });
    // The biased sessions must reach the held-up branch, or this property says nothing about it.
    expect(held).toBeGreaterThan(0);
  });

  test('judge: held up exactly when ahead on the first half and at the bar on the held-out half', () => {
    // Random sessions rarely lose the first half and pass the held-out one, so the rule is also
    // checked on random halves, with net 0 and z exactly at the bar among them.
    forSeeds(500, (seed) => {
      const rng = mulberry32(seed);
      const zRequired = 2 + rng() * 2;
      const pick = <T>(options: readonly T[]) => options[Math.floor(rng() * options.length)];
      const halfOf = (): HalfResult => {
        const net = pick([-40, -1, 0, 1, 40]);
        return {
          rolls: 200,
          net,
          wagered: 1000,
          playerEdge: net / 1000,
          z: pick([null, -3, 0, zRequired - 0.01, zRequired, zRequired + 1]),
        };
      };
      const firstHalf = halfOf();
      const heldOut = halfOf();
      const rolls = pick([EDGE_MIN_ROLLS - 1, EDGE_MIN_ROLLS, 2000]);
      const expected =
        rolls < EDGE_MIN_ROLLS
          ? 'insufficient-rolls'
          : firstHalf.net > 0 && heldOut.z !== null && heldOut.z >= zRequired
            ? 'held-up'
            : 'no-edge';
      expect(judge(firstHalf, heldOut, zRequired, rolls)).toBe(expected);
    });
  });

  test('the held-out half never sees the first half, and the first half never sees the held-out half', () => {
    forSeeds(SEEDS, (seed) => {
      const { session, table } = tableFor(seed);
      if (table.status !== 'ok') return;
      const options = { tableMinimum: session.tableMinimum };
      const otherSeed = seed + 1000;
      const newFirst = buildEdgeTable(swapHalf(session, table.splitAt, 'first', otherSeed), options) as OkTable;
      const newHeld = buildEdgeTable(swapHalf(session, table.splitAt, 'held-out', otherSeed), options) as OkTable;
      const firstSwapped = byId(newFirst.rows);
      const heldSwapped = byId(newHeld.rows);
      for (const r of table.rows) {
        expect(firstSwapped.get(r.id)!.heldOut).toEqual(r.heldOut);
        expect(heldSwapped.get(r.id)!.firstHalf).toEqual(r.firstHalf);
      }
    });
  });
});
