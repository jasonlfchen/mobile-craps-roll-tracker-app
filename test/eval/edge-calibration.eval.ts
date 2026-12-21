/**
 * Calibration run for the Edge finder: fresh dice every run, no API calls, no cost.
 *   RUN_EDGE_CALIBRATION=1 npm run eval -- --no-watchman
 * EDGE_CAL_SESSIONS (default 500) sessions of each kind, EDGE_CAL_ROLLS (default 1000) rolls each.
 * The seed comes from the clock and is printed; EDGE_CAL_SEED=<n> replays a run exactly.
 * Results are written to test/eval/results/, which is gitignored.
 */
import { mkdirSync, writeFileSync } from 'fs';
import path from 'path';

import { fairRolls, fewerSevens } from '@/domain/coach/edge/__fixtures__/dice';
import { EDGE_TABLE_MINIMUM } from '@/domain/coach/edge/config';
import type { SimRoll } from '@/domain/bets/simulate';

import { calibrationFailures, runSession, summarize, summaryLine, type KindSummary } from './lib/edge-calibration';

const RUN = process.env.RUN_EDGE_CALIBRATION === '1';
const SESSIONS = Number(process.env.EDGE_CAL_SESSIONS ?? 500);
const ROLLS = Number(process.env.EDGE_CAL_ROLLS ?? 1000);
const SEED = Number(process.env.EDGE_CAL_SEED ?? Date.now() % 2_147_483_647);

/**
 * Lowest share of fewer-7s sessions (rethrow 0.3, 1000 rolls) where Place 6 or 8 must hold up. The
 * first full run (2026-12-21, seed 412426327) measured 5.6% (3.9% to 8.0%), so 3% fails a real loss
 * of power without failing on chance. Only valid at the default 1000 rolls; set EDGE_CAL_ROLLS and
 * the check is skipped.
 */
const DETECTION_FLOOR: number | null = process.env.EDGE_CAL_ROLLS ? null : 0.03;

type Kind = { name: string; rolls: (seed: number) => SimRoll[] };
const KINDS: Kind[] = [
  { name: 'fair', rolls: (seed) => fairRolls(seed, ROLLS) },
  { name: 'fewer-7s-0.3', rolls: (seed) => fewerSevens(seed, ROLLS, 0.3) },
  { name: 'near-fair-0.1', rolls: (seed) => fewerSevens(seed, ROLLS, 0.1) },
];

const describeRun = RUN ? describe : describe.skip;

describeRun('edge finder calibration', () => {
  test('false alarms, detection and pressing on fresh dice', () => {
    console.log(`seed ${SEED}: ${SESSIONS} sessions of ${ROLLS} rolls per kind (EDGE_CAL_SEED=${SEED} to replay)`);
    const summaries: KindSummary[] = KINDS.map((kind, k) => {
      const results = Array.from({ length: SESSIONS }, (_, i) =>
        runSession(kind.rolls(SEED + k * 1_000_003 + i), EDGE_TABLE_MINIMUM),
      );
      const summary = summarize(kind.name, results);
      console.log(summaryLine(summary));
      return summary;
    });

    const [fair, fewer] = summaries;
    const failures = calibrationFailures(fair, fewer, DETECTION_FLOOR);

    const dir = path.join(__dirname, 'results');
    mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `edge-calibration-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    writeFileSync(
      file,
      JSON.stringify(
        { seed: SEED, sessions: SESSIONS, rolls: ROLLS, detectionFloor: DETECTION_FLOOR, summaries, failures },
        null,
        2,
      ),
    );
    console.log(`results: ${file}`);

    expect(failures).toEqual([]);
  });
});
