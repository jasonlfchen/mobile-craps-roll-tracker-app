/**
 * Judge calibration: checks the Claude judge's scores against a person's on the same recaps.
 * Pure functions only. The runner in test/eval/ reads and writes the files.
 */
import { mulberry32 } from '@/domain/bets/random';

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

/**
 * The dimensions a calibration compares, how they combine, and which a second look covers. The
 * recap's is the default; the strategy-ideas calibration passes its own.
 */
export type CalibrationRubric<D extends string> = {
  ids: readonly D[];
  weighted: (scores: Record<D, number>) => number;
  secondLook: readonly D[];
};

/** The dimensions a recap second look covers. Clarity is taste, so a gap there is reported, not adjudicated. */
export const SECOND_LOOK_DIMENSIONS: readonly RubricId[] = ['accuracy', 'honesty', 'usefulness'];

export const RECAP_RUBRIC: CalibrationRubric<RubricId> = {
  ids: RUBRIC.map((d) => d.id),
  weighted: weightedScore,
  secondLook: SECOND_LOOK_DIMENSIONS,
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
export function blankScoresCsv<D extends string = RubricId>(
  ids: readonly string[],
  rubric: CalibrationRubric<D> = RECAP_RUBRIC as unknown as CalibrationRubric<D>,
): string {
  const blank = ','.repeat(rubric.ids.length);
  return [scoreHeader(rubric), ...ids.map((id) => `${id}${blank}`)].join('\n') + '\n';
}

const scoreHeader = <D extends string>(rubric: CalibrationRubric<D>): string => ['id', ...rubric.ids].join(',');

const recap = <D extends string>(): CalibrationRubric<D> => RECAP_RUBRIC as unknown as CalibrationRubric<D>;

/**
 * Reads the filled score file. Throws on a wrong header, an unknown or duplicate id, a missing id,
 * a blank cell, or a score that is not a whole number from 1 to 5.
 */
export function parseHumanScores<D extends string = RubricId>(
  csv: string,
  expectedIds: readonly string[],
  rubric: CalibrationRubric<D> = recap<D>(),
): Map<string, Record<D, number>> {
  const lines = csv
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length === 0) throw new Error('the score file is empty');
  if (lines[0] !== scoreHeader(rubric)) throw new Error(`header must be ${scoreHeader(rubric)}`);

  const expected = new Set(expectedIds);
  const scores = new Map<string, Record<D, number>>();
  for (const line of lines.slice(1)) {
    const cells = line.split(',').map((cell) => cell.trim());
    if (cells.length !== rubric.ids.length + 1)
      throw new Error(`row must have ${rubric.ids.length + 1} cells: ${line}`);
    const [id, ...values] = cells;
    if (!expected.has(id)) throw new Error(`unknown id ${id}`);
    if (scores.has(id)) throw new Error(`duplicate id ${id}`);
    const row = {} as Record<D, number>;
    rubric.ids.forEach((dimension, i) => {
      const value = values[i];
      if (!/^[1-5]$/.test(value)) {
        throw new Error(`${id} ${dimension} must be a whole number from 1 to 5 (got "${value}")`);
      }
      row[dimension] = Number(value);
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

export type CalibrationResult<D extends string = RubricId> = {
  n: number;
  dimensions: Record<D, DimensionStats>;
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
    for (let start = 0; start < order.length;) {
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
export function compare<D extends string = RubricId>(
  human: ReadonlyMap<string, Record<D, number>>,
  judge: ReadonlyMap<string, Record<D, number>>,
  rubric: CalibrationRubric<D> = recap<D>(),
): CalibrationResult<D> {
  const ids = [...human.keys()].filter((id) => judge.has(id));
  if (ids.length === 0) throw new Error('no ids in common');

  const dimensions = {} as Record<D, DimensionStats>;
  for (const id of rubric.ids) {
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

  const humanOverall = ids.map((item) => rubric.weighted(human.get(item)!));
  const judgeOverall = ids.map((item) => rubric.weighted(judge.get(item)!));
  const overall = {
    meanDiff: judgeOverall.reduce((sum, v, i) => sum + (v - humanOverall[i]), 0) / ids.length,
    spearman: spearman(humanOverall, judgeOverall),
  };

  return { n: ids.length, dimensions, overall };
}

/** The dimensions that miss the calibration target. Empty when the judge is calibrated. */
export function missesTarget<D extends string = RubricId>(
  result: CalibrationResult<D>,
  rubric: CalibrationRubric<D> = recap<D>(),
): string[] {
  return rubric.ids
    .filter((d) => result.dimensions[d].quadraticKappa < KAPPA_TARGET)
    .map((d) => `${d} quadratic kappa ${result.dimensions[d].quadraticKappa.toFixed(2)} below ${KAPPA_TARGET}`);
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
export function compareBinary<D extends string = RubricId>(
  human: ReadonlyMap<string, Record<D, number>>,
  judge: ReadonlyMap<string, Record<D, number>>,
  judgePassAt: number,
  rubric: CalibrationRubric<D> = recap<D>(),
  humanPassAt: number = HUMAN_PASS_AT,
): Record<D, BinaryStats> {
  const ids = [...human.keys()].filter((id) => judge.has(id));
  if (ids.length === 0) throw new Error('no ids in common');
  const n = ids.length;

  const out = {} as Record<D, BinaryStats>;
  for (const id of rubric.ids) {
    const pairs = ids.map(
      (item) => [human.get(item)![id] >= humanPassAt, judge.get(item)![id] >= judgePassAt] as const,
    );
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
export function constantHumanDimensions<D extends string = RubricId>(
  human: ReadonlyMap<string, Record<D, number>>,
  rubric: CalibrationRubric<D> = recap<D>(),
): D[] {
  const rows = [...human.values()];
  if (rows.length === 0) return [];
  return rubric.ids.filter((d) => rows.every((r) => r[d] === rows[0][d]));
}

/** One person-vs-judge cell that differs enough to look at again. */
export type LookCell<D extends string = RubricId> = { id: string; dimension: D; human: number; judge: number };

/** `judge` means the judge's score was right and the person's is replaced. `me` means the person's stands. */
export type Verdict = 'judge' | 'me';

export const cellKey = (id: string, dimension: string): string => `${id}:${dimension}`;

/** Every cell of the rubric's second-look dimensions where the two scores differ by at least `minGap`. */
export function selectSecondLook<D extends string = RubricId>(
  human: ReadonlyMap<string, Record<D, number>>,
  judge: ReadonlyMap<string, Record<D, number>>,
  minGap = 2,
  rubric: CalibrationRubric<D> = recap<D>(),
): LookCell<D>[] {
  const cells: LookCell<D>[] = [];
  for (const id of [...human.keys()].sort()) {
    const j = judge.get(id);
    if (!j) continue;
    for (const dimension of rubric.secondLook) {
      const h = human.get(id)![dimension];
      if (Math.abs(h - j[dimension]) >= minGap) cells.push({ id, dimension, human: h, judge: j[dimension] });
    }
  }
  return cells;
}

const VERDICT_HEADER = 'id,dimension,verdict';

/** The verdict file: one row per flagged cell. A blank verdict is allowed while the sheet is open. */
export function blankVerdictsCsv(
  cells: readonly LookCell<string>[],
  seeded: ReadonlyMap<string, Verdict> = new Map(),
): string {
  const rows = cells.map((c) => `${c.id},${c.dimension},${seeded.get(cellKey(c.id, c.dimension)) ?? ''}`);
  return [VERDICT_HEADER, ...rows].join('\n') + '\n';
}

/**
 * Reads the verdict file. Rejects a row for a cell that was not flagged, a repeated cell, an unknown
 * verdict word, and a flagged cell with no row. A blank verdict comes back as null.
 */
export function parseVerdicts(csv: string, cells: readonly LookCell<string>[]): Map<string, Verdict | null> {
  const lines = csv
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length === 0) throw new Error('the verdict file is empty');
  if (lines[0] !== VERDICT_HEADER) throw new Error(`header must be ${VERDICT_HEADER}`);

  const flagged = new Set(cells.map((c) => cellKey(c.id, c.dimension)));
  const out = new Map<string, Verdict | null>();
  for (const line of lines.slice(1)) {
    const [id, dimension, verdict = ''] = line.split(',').map((cell) => cell.trim());
    const key = cellKey(id, dimension);
    if (!flagged.has(key)) throw new Error(`${key} was not flagged for a second look`);
    if (out.has(key)) throw new Error(`duplicate row for ${key}`);
    if (verdict !== '' && verdict !== 'judge' && verdict !== 'me') {
      throw new Error(`${key} verdict must be judge or me, or blank (got "${verdict}")`);
    }
    out.set(key, verdict === '' ? null : (verdict as Verdict));
  }
  const missing = [...flagged].filter((key) => !out.has(key));
  if (missing.length > 0) throw new Error(`no row for ${missing.join(', ')}`);
  return out;
}

/**
 * The person's scores with the judge's score put in wherever the verdict is `judge`. Every flagged
 * cell must have a verdict first, so a half-filled file cannot quietly change the scores.
 */
export function applyVerdicts<D extends string = RubricId>(
  human: ReadonlyMap<string, Record<D, number>>,
  judge: ReadonlyMap<string, Record<D, number>>,
  cells: readonly LookCell<D>[],
  verdicts: ReadonlyMap<string, Verdict | null>,
): Map<string, Record<D, number>> {
  for (const c of cells) {
    if (!verdicts.get(cellKey(c.id, c.dimension))) {
      throw new Error(`no verdict for ${cellKey(c.id, c.dimension)}; fill every flagged cell before applying`);
    }
  }
  const out = new Map<string, Record<D, number>>();
  for (const [id, scores] of human) out.set(id, { ...scores });
  for (const c of cells) {
    if (verdicts.get(cellKey(c.id, c.dimension)) === 'judge') {
      out.get(c.id)![c.dimension] = judge.get(c.id)![c.dimension];
    }
  }
  return out;
}

/** The second-look sheet: each open cell with the findings, the recap, both scores and the judge's quote. */
export type SecondLookEntry = {
  id: string;
  findings: string;
  narration: string;
  cells: { dimension: string; human: number; judge: number; quote: string; reason?: string }[];
  /** Headings for the two blocks; the recap's by default. */
  sourceLabel?: string;
  textLabel?: string;
};

/** Lists only the cells still open. The judge's quote is shown as the judge gave it, with no added reasoning. */
export function buildSecondLookSheet(entries: readonly SecondLookEntry[]): string {
  const body = entries
    .map((entry) => {
      // Older saved results have no reason; the line is left out rather than shown as empty.
      const lines = entry.cells.flatMap((c) => [
        `- **${c.dimension}**: you gave ${c.human}, the judge gave ${c.judge}. The judge's quote: "${c.quote}"`,
        ...(c.reason ? [`  The judge's reason: ${c.reason}`] : []),
      ]);
      return [
        `### ${entry.id}`,
        '',
        `**${entry.sourceLabel ?? 'Findings the recap was based on'}:**`,
        '',
        '```json',
        entry.findings,
        '```',
        '',
        `**${entry.textLabel ?? 'Recap'}:**`,
        '',
        `> ${entry.narration.replace(/\n/g, '\n> ')}`,
        '',
        '**Open cells.** For each, write `judge` if the judge was right and your score was wrong, or `me` if your score stands. Put it in second-look.csv.',
        '',
        ...lines,
        '',
      ].join('\n');
    })
    .join('\n');
  return [
    '# Second look at the disagreements',
    '',
    'You see the judge\u2019s quote here, so this is not a blind check. Its purpose is to decide whether the judge or your score is right for each cell.',
    '',
    body,
  ].join('\n');
}

/** Writes a full score file (id and every dimension) for a score map. */
export function scoresCsv<D extends string = RubricId>(
  scores: ReadonlyMap<string, Record<D, number>>,
  ids: readonly string[],
  rubric: CalibrationRubric<D> = recap<D>(),
): string {
  const rows = ids.map((id) => [id, ...rubric.ids.map((d) => scores.get(id)![d])].join(','));
  return [scoreHeader(rubric), ...rows].join('\n') + '\n';
}
