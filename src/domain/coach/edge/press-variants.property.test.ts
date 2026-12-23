import { forSeeds } from '@/testUtils/random-sessions';
import { EDGE_MIN_ROLLS, REPLAY_BANKROLL } from './config';
import { sessionFor, swapHalf } from './__fixtures__/sessions';
import { bestPerBase, buildPressVariants, type PressReport, type PressRow } from './press-variants';
import type { ReplayResult } from './replay';

/**
 * Each report replays 48 variants and 12 flat bets on both halves, and the half-swap test builds two
 * more per seed. 25 seeds keep the file to a few seconds; 40 took about 7.
 */
const SEEDS = 25;

const built = new Map<number, { session: ReturnType<typeof sessionFor>; report: PressReport | null }>();

/** The session and press report for a seed, built once and shared by every test. */
const reportFor = (seed: number) => {
  let entry = built.get(seed);
  if (!entry) {
    const session = sessionFor(seed);
    entry = { session, report: buildPressVariants(session.rolls, session.tableMinimum) };
    built.set(seed, entry);
  }
  return entry;
};

const forReports = (check: (report: PressReport, seed: number) => void) =>
  forSeeds(SEEDS, (seed) => {
    const { report } = reportFor(seed);
    if (report) check(report, seed);
  });

const replaysOf = (row: PressRow) => [row.firstHalf, row.heldOut, row.flatFirstHalf, row.flatHeldOut];

describe('buildPressVariants properties', () => {
  test('builds a report exactly from EDGE_MIN_ROLLS rolls, split at half the log rounded down', () => {
    forSeeds(SEEDS, (seed) => {
      const { session, report } = reportFor(seed);
      const n = session.rolls.length;
      if (n < EDGE_MIN_ROLLS) {
        expect(report).toBeNull();
        return;
      }
      expect(report).not.toBeNull();
      expect(report!.rolls).toBe(n);
      expect(report!.splitAt).toBe(Math.floor(n / 2));
    });
  });

  test('48 variants with unique ids, ordered by first-half profit and then by id', () => {
    forReports((report) => {
      expect(report.rows).toHaveLength(48);
      expect(new Set(report.rows.map((r) => r.id)).size).toBe(48);
      for (let i = 1; i < report.rows.length; i++) {
        const [a, b] = [report.rows[i - 1], report.rows[i]];
        expect(b.firstHalf.profit).toBeLessThanOrEqual(a.firstHalf.profit);
        if (b.firstHalf.profit === a.firstHalf.profit) expect(a.id.localeCompare(b.id)).toBeLessThan(0);
      }
    });
  });

  test('every style of one bet is compared with the same flat replay', () => {
    forReports((report) => {
      const flat = new Map<string, Pick<PressRow, 'flatFirstHalf' | 'flatHeldOut'>>();
      for (const r of report.rows) {
        const seen = flat.get(r.baseId);
        if (seen) expect({ flatFirstHalf: r.flatFirstHalf, flatHeldOut: r.flatHeldOut }).toEqual(seen);
        else flat.set(r.baseId, { flatFirstHalf: r.flatFirstHalf, flatHeldOut: r.flatHeldOut });
      }
    });
  });

  test('every replay is consistent: profit from the bankroll, and a bust roll only on a bust', () => {
    forReports((report) => {
      const halfLength = (replay: ReplayResult, row: PressRow) =>
        replay === row.firstHalf || replay === row.flatFirstHalf ? report.splitAt : report.rolls - report.splitAt;
      for (const r of report.rows) {
        for (const replay of replaysOf(r)) {
          expect(replay.profit).toBe(replay.ending - REPLAY_BANKROLL);
          expect(replay.ending).toBeGreaterThanOrEqual(0);
          if (replay.busted) {
            expect(replay.bustRoll).toBeGreaterThanOrEqual(1);
            expect(replay.bustRoll).toBeLessThanOrEqual(halfLength(replay, r));
          } else {
            expect(replay.bustRoll).toBeNull();
          }
        }
      }
    });
  });

  test('the held-out half never sees the first half, and the first half never sees the held-out half', () => {
    forSeeds(SEEDS, (seed) => {
      const { session, report } = reportFor(seed);
      if (!report) return;
      const otherSeed = seed + 1000;
      const rowsOf = (rolls: ReturnType<typeof swapHalf>) =>
        new Map(buildPressVariants(rolls, session.tableMinimum)!.rows.map((r) => [r.id, r]));
      const firstSwapped = rowsOf(swapHalf(session, report.splitAt, 'first', otherSeed));
      const heldSwapped = rowsOf(swapHalf(session, report.splitAt, 'held-out', otherSeed));
      for (const r of report.rows) {
        const f = firstSwapped.get(r.id)!;
        const h = heldSwapped.get(r.id)!;
        expect([f.heldOut, f.flatHeldOut]).toEqual([r.heldOut, r.flatHeldOut]);
        expect([h.firstHalf, h.flatFirstHalf]).toEqual([r.firstHalf, r.flatFirstHalf]);
      }
    });
  });

  test('bestPerBase keeps the first row of each bet, in order, up to the limit', () => {
    forReports((report, seed) => {
      const limit = 1 + (seed % 15);
      const best = bestPerBase(report.rows, limit);
      const firsts = report.rows.filter((r, i) => report.rows.findIndex((x) => x.baseId === r.baseId) === i);
      expect(best).toEqual(firsts.slice(0, limit));
    });
  });
});
