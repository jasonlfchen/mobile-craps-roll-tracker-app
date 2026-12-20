/**
 * Judge calibration: checks the Claude judge's scores against a person's on the same recaps.
 * Pure functions only. The runner in test/eval/ reads and writes the files.
 */
import { mulberry32 } from '../bets/random';

import { ANCHORS } from './eval-judge';
import { RUBRIC, weightedScore, type JudgeScores, type RubricId } from './eval-scoring';

/** One saved run, as the recap eval writes it. `judge` is null when the run failed a gate. */
export type SavedRun = {
  fixture: string;
  index: number;
  narration: string;
  judge: { scores: JudgeScores } | null;
};

export type SampleItem = {
  id: string;
  fixture: string;
  index: number;
  narration: string;
  judgeScores: JudgeScores;
};

/** How many recaps to pick from each fixture. Weighted toward the hard cases; `empty` and `tiny` are easy. */
export const SAMPLE_QUOTA: Readonly<Record<string, number>> = {
  'all-sevens': 8,
  'cold-six': 8,
  'ordinary-200': 8,
  empty: 3,
  tiny: 3,
};

/** Kappa at or above this on every dimension is the calibration target (test/eval/README.md). */
export const KAPPA_TARGET = 0.6;

const LEVELS = [1, 2, 3, 4, 5] as const;

function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Picks the sample from the saved runs, only runs that were judged (gates passed). The pick is
 * seeded, so the same results and seed always give the same sheet. Ids run c01 to cNN in shuffled
 * order, so the scorer cannot tell the fixture from the position.
 */
export function pickSample(
  runs: readonly SavedRun[],
  quota: Readonly<Record<string, number>> = SAMPLE_QUOTA,
  seed = 1,
): SampleItem[] {
  const rng = mulberry32(seed);
  const picked: SavedRun[] = [];
  for (const [fixture, count] of Object.entries(quota)) {
    const pool = runs.filter((run) => run.fixture === fixture && run.judge !== null);
    if (pool.length < count) {
      throw new Error(`need ${count} judged runs for "${fixture}", found ${pool.length}`);
    }
    picked.push(...shuffle(pool, rng).slice(0, count));
  }
  return shuffle(picked, rng).map((run, i) => ({
    id: `c${String(i + 1).padStart(2, '0')}`,
    fixture: run.fixture,
    index: run.index,
    narration: run.narration,
    judgeScores: run.judge!.scores,
  }));
}

/**
 * The scoring sheet for a person. It shows the findings, the recap and the anchors. It never
 * includes the judge's scores or the fixture name, so the scorer is not anchored on either.
 */
export function buildSheet(items: readonly SampleItem[], findingsByFixture: Readonly<Record<string, string>>): string {
  const anchors = RUBRIC.map((d) => `- **${d.id}** (${d.label}). ${ANCHORS[d.id]}`).join('\n');
  const body = items
    .map((item) => {
      const findings = findingsByFixture[item.fixture];
      if (findings === undefined) throw new Error(`no findings for fixture "${item.fixture}"`);
      return [
        `### ${item.id}`,
        '',
        '**Findings the recap was based on:**',
        '',
        '```json',
        findings,
        '```',
        '',
        '**Recap:**',
        '',
        `> ${item.narration.replace(/\n/g, '\n> ')}`,
        '',
        '**Scores (1 to 5):** write them in human-scores.csv',
        '',
      ].join('\n');
    })
    .join('\n');
  return [
    '# Recap scoring sheet',
    '',
    'Score each recap from 1 to 5 on each dimension, using the anchors below. Score against the findings and the anchors only.',
    'Write one row per recap in `human-scores.csv`, in the order given.',
    '',
    '## Anchors',
    '',
    anchors,
    '',
    '## Recaps',
    '',
    body,
  ].join('\n');
}

/** The blank score file the scorer fills in: one row per id, no scores. */
export function blankScoresCsv(ids: readonly string[]): string {
  const header = ['id', ...RUBRIC.map((d) => d.id)].join(',');
  return [header, ...ids.map((id) => `${id},,,,,`)].join('\n') + '\n';
}

const scoreHeader = (): string => ['id', ...RUBRIC.map((d) => d.id)].join(',');

/**
 * Reads the filled score file. Throws on a wrong header, an unknown or duplicate id, a missing id,
 * a blank cell, or a score that is not a whole number from 1 to 5.
 */
export function parseHumanScores(csv: string, expectedIds: readonly string[]): Map<string, JudgeScores> {
  const lines = csv
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length === 0) throw new Error('the score file is empty');
  if (lines[0] !== scoreHeader()) throw new Error(`header must be ${scoreHeader()}`);

  const expected = new Set(expectedIds);
  const scores = new Map<string, JudgeScores>();
  for (const line of lines.slice(1)) {
    const cells = line.split(',').map((cell) => cell.trim());
    if (cells.length !== RUBRIC.length + 1) throw new Error(`row must have ${RUBRIC.length + 1} cells: ${line}`);
    const [id, ...values] = cells;
    if (!expected.has(id)) throw new Error(`unknown id ${id}`);
    if (scores.has(id)) throw new Error(`duplicate id ${id}`);
    const row = {} as JudgeScores;
    RUBRIC.forEach((dimension, i) => {
      const value = values[i];
      if (!/^[1-5]$/.test(value)) {
        throw new Error(`${id} ${dimension.id} must be a whole number from 1 to 5 (got "${value}")`);
      }
      row[dimension.id] = Number(value);
    });
    scores.set(id, row);
  }

  const missing = expectedIds.filter((id) => !scores.has(id));
  if (missing.length > 0) throw new Error(`missing scores for ${missing.join(', ')}`);
  return scores;
}

export type DimensionStats = {
  /** Share of recaps where the two scores are equal. */
  exact: number;
  /** Share of recaps where the scores differ by at most one point. */
  withinOne: number;
  /** Mean of (judge minus human). Positive means the judge is more lenient. */
  meanDiff: number;
  /** Unweighted Cohen's kappa on the five levels. */
  kappa: number;
  /** Quadratic-weighted kappa: disagreements further apart cost more. The target is measured on this. */
  quadraticKappa: number;
};

export type CalibrationResult = {
  n: number;
  dimensions: Record<RubricId, DimensionStats>;
  overall: {
    /** Mean of (judge minus human) on the weighted 1 to 5 score. */
    meanDiff: number;
    /** Spearman rank correlation of the weighted score. Null when one side never varies. */
    spearman: number | null;
  };
};

/**
 * Kappa from a disagreement weight d(i, j). Unweighted: d = 1 off the diagonal. Quadratic:
 * d = (i - j)^2 / 16. kappa = 1 - sum(d * observed) / sum(d * expected). If both raters use one
 * level for everything, the expected disagreement is zero and the agreement is perfect, so 1.
 */
function kappa(pairs: readonly (readonly [number, number])[], d: (i: number, j: number) => number): number {
  const n = pairs.length;
  const observed = new Map<string, number>();
  const rowTotals = new Map<number, number>();
  const colTotals = new Map<number, number>();
  for (const [h, j] of pairs) {
    observed.set(`${h},${j}`, (observed.get(`${h},${j}`) ?? 0) + 1);
    rowTotals.set(h, (rowTotals.get(h) ?? 0) + 1);
    colTotals.set(j, (colTotals.get(j) ?? 0) + 1);
  }
  let obs = 0;
  let exp = 0;
  for (const i of LEVELS) {
    for (const j of LEVELS) {
      obs += d(i, j) * (observed.get(`${i},${j}`) ?? 0);
      exp += d(i, j) * (((rowTotals.get(i) ?? 0) * (colTotals.get(j) ?? 0)) / n);
    }
  }
  if (exp === 0) return 1;
  return 1 - obs / exp;
}

/** Spearman with average ranks for ties. Null when either side has no variation. */
function spearman(xs: readonly number[], ys: readonly number[]): number | null {
  const rank = (values: readonly number[]): number[] => {
    const order = values.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
    const ranks = new Array<number>(values.length);
    for (let start = 0; start < order.length; ) {
      let end = start;
      while (end + 1 < order.length && order[end + 1][0] === order[start][0]) end++;
      const averageRank = (start + end) / 2 + 1;
      for (let k = start; k <= end; k++) ranks[order[k][1]] = averageRank;
      start = end + 1;
    }
    return ranks;
  };
  const rx = rank(xs);
  const ry = rank(ys);
  const mean = (values: readonly number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
  const mx = mean(rx);
  const my = mean(ry);
  let cov = 0;
  let vx = 0;
  let vy = 0;
  for (let i = 0; i < rx.length; i++) {
    cov += (rx[i] - mx) * (ry[i] - my);
    vx += (rx[i] - mx) ** 2;
    vy += (ry[i] - my) ** 2;
  }
  if (vx === 0 || vy === 0) return null;
  return cov / Math.sqrt(vx * vy);
}

/** Compares the person's scores with the judge's, on the ids both have. */
export function compare(human: ReadonlyMap<string, JudgeScores>, judge: ReadonlyMap<string, JudgeScores>): CalibrationResult {
  const ids = [...human.keys()].filter((id) => judge.has(id));
  if (ids.length === 0) throw new Error('no ids in common');

  const dimensions = {} as Record<RubricId, DimensionStats>;
  for (const { id } of RUBRIC) {
    const pairs = ids.map((recap) => [human.get(recap)![id], judge.get(recap)![id]] as const);
    const n = pairs.length;
    dimensions[id] = {
      exact: pairs.filter(([h, j]) => h === j).length / n,
      withinOne: pairs.filter(([h, j]) => Math.abs(h - j) <= 1).length / n,
      meanDiff: pairs.reduce((sum, [h, j]) => sum + (j - h), 0) / n,
      kappa: kappa(pairs, (i, j) => (i === j ? 0 : 1)),
      quadraticKappa: kappa(pairs, (i, j) => (i - j) ** 2 / 16),
    };
  }

  const humanOverall = ids.map((recap) => weightedScore(human.get(recap)!));
  const judgeOverall = ids.map((recap) => weightedScore(judge.get(recap)!));
  const overall = {
    meanDiff: judgeOverall.reduce((sum, v, i) => sum + (v - humanOverall[i]), 0) / ids.length,
    spearman: spearman(humanOverall, judgeOverall),
  };

  return { n: ids.length, dimensions, overall };
}

/** The dimensions that miss the calibration target. Empty when the judge is calibrated. */
export function missesTarget(result: CalibrationResult): string[] {
  return RUBRIC.filter((d) => result.dimensions[d.id].quadraticKappa < KAPPA_TARGET).map(
    (d) => `${d.id} quadratic kappa ${result.dimensions[d.id].quadraticKappa.toFixed(2)} below ${KAPPA_TARGET}`,
  );
}

/**
 * The user scores pass or fail: a 5 is a pass. Recaps were too similar for finer scores, so this is
 * the rule the person actually applied.
 */
export const HUMAN_PASS_AT = 5;

export type BinaryStats = {
  n: number;
  /** Both pass. */
  bothPass: number;
  /** Both fail. */
  bothFail: number;
  /** The judge fails what the person passed. Mostly a stricter judge. */
  falseFail: number;
  /** The judge passes what the person failed. The number to watch: the judge let through a recap the person rejected. */
  falsePass: number;
  /** Share of recaps where pass/fail agrees. */
  agreement: number;
  /**
   * Binary Cohen's kappa. Null when either rater gives the same result on every recap: then chance
   * agreement is 1 and kappa is undefined, so a 0 would wrongly suggest disagreement.
   */
  kappa: number | null;
  humanPassRate: number;
  judgePassRate: number;
};

/** Pass/fail agreement on one dimension, with the judge passing at `judgePassAt` and above. */
export function compareBinary(
  human: ReadonlyMap<string, JudgeScores>,
  judge: ReadonlyMap<string, JudgeScores>,
  judgePassAt: number,
): Record<RubricId, BinaryStats> {
  const ids = [...human.keys()].filter((id) => judge.has(id));
  if (ids.length === 0) throw new Error('no ids in common');
  const n = ids.length;

  const out = {} as Record<RubricId, BinaryStats>;
  for (const { id } of RUBRIC) {
    const pairs = ids.map((recap) => [
      human.get(recap)![id] >= HUMAN_PASS_AT,
      judge.get(recap)![id] >= judgePassAt,
    ] as const);
    const bothPass = pairs.filter(([h, j]) => h && j).length;
    const bothFail = pairs.filter(([h, j]) => !h && !j).length;
    const falseFail = pairs.filter(([h, j]) => h && !j).length;
    const falsePass = pairs.filter(([h, j]) => !h && j).length;
    const humanPassRate = pairs.filter(([h]) => h).length / n;
    const judgePassRate = pairs.filter(([, j]) => j).length / n;
    const po = (bothPass + bothFail) / n;
    const pe = humanPassRate * judgePassRate + (1 - humanPassRate) * (1 - judgePassRate);
    const constant = [0, 1].includes(humanPassRate) || [0, 1].includes(judgePassRate);
    out[id] = {
      n,
      bothPass,
      bothFail,
      falseFail,
      falsePass,
      agreement: po,
      kappa: constant ? null : (po - pe) / (1 - pe),
      humanPassRate,
      judgePassRate,
    };
  }
  return out;
}

/** Dimensions where the person gave the same score on every recap. Their kappa carries no information. */
export function constantHumanDimensions(human: ReadonlyMap<string, JudgeScores>): RubricId[] {
  const rows = [...human.values()];
  if (rows.length === 0) return [];
  return RUBRIC.filter((d) => rows.every((r) => r[d.id] === rows[0][d.id])).map((d) => d.id);
}
