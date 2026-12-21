/**
 * Judge calibration. Runs only with RUN_CALIBRATION set, and never calls the API.
 *   RUN_CALIBRATION=build  picks the sample from a saved live result and writes the scoring sheet
 *   RUN_CALIBRATION=score  compares a score file with the judge (HUMAN_SCORES, default human-scores.csv)
 *   RUN_CALIBRATION=secondlook  writes the open disagreements to second-look.md and second-look.csv,
 *                          from human-scores.v1.csv. Shows the judge's quote, so it is not blind.
 *   RUN_CALIBRATION=apply  reads second-look.csv and writes human-scores.v2.csv from v1
 * Optional: EVAL_RESULT=<path> (default the newest live result), CALIBRATION_SEED=<n> (default 1),
 * EVAL_FORCE=1 (let build replace a score file that already has rows).
 * Files go to test/eval/calibration/, which is gitignored. See test/eval/README.md.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';

import {
  applyVerdicts,
  blankScoresCsv,
  blankVerdictsCsv,
  buildSecondLookSheet,
  buildSheet,
  cellKey,
  parseVerdicts,
  scoresCsv,
  selectSecondLook,
  type SecondLookEntry,
  type Verdict,
  compare,
  compareBinary,
  constantHumanDimensions,
  missesTarget,
  parseHumanScores,
  pickSample,
  SAMPLE_QUOTA,
  type SavedRun,
} from '@/domain/coach/eval-calibration';
import { HUMAN_PASS_AT } from '@/domain/coach/eval-calibration';
import { RUBRIC, type JudgeScores } from '@/domain/coach/eval-scoring';

import { FIXTURES } from './fixtures';

const MODE = process.env.RUN_CALIBRATION;

/** Jest buffers console.log, so the runner writes its output straight to stdout. */
const say = (text: string): void => {
  process.stdout.write(`${text}\n`);
};
const RESULTS = path.join(__dirname, 'results');
const DIR = path.join(__dirname, 'calibration');
const SHEET = path.join(DIR, 'sheet.md');
/** Which score file to compare. The default is the file the person filled in; v1 and v2 are kept as named copies. */
const CSV = path.join(DIR, process.env.HUMAN_SCORES ?? 'human-scores.csv');
const KEY = path.join(DIR, 'key.json');
const REPORT = path.join(DIR, 'report.json');
const V1 = path.join(DIR, 'human-scores.v1.csv');
const V2 = path.join(DIR, 'human-scores.v2.csv');
const SECOND_MD = path.join(DIR, 'second-look.md');
const SECOND_CSV = path.join(DIR, 'second-look.csv');

/**
 * The user's rulings from chat (2026-12-19): the judge was right on these accuracy cells. They are
 * written into second-look.csv up front, so apply can be re-run and the rulings stay on record.
 */
const SEEDED_RULINGS = new Map<string, Verdict>([
  ['c07:accuracy', 'judge'],
  ['c16:accuracy', 'judge'],
  ['c22:accuracy', 'judge'],
]);

type SavedFile = {
  runs: { fixture: string; index: number; narration: string; judge: { scores: JudgeScores } | null }[];
};

type KeyFile = {
  resultFile: string;
  seed: number;
  items: { id: string; fixture: string; index: number; judgeScores: JudgeScores }[];
};

/** The newest live result: names are timestamps, so the last one in sort order is the newest. */
function resultPath(): string {
  if (process.env.EVAL_RESULT) return path.resolve(process.env.EVAL_RESULT);
  const files = readdirSync(RESULTS)
    .filter((f) => f.endsWith('.json') && !f.endsWith('-dry.json'))
    .sort();
  if (files.length === 0) throw new Error('no live result file in test/eval/results');
  return path.join(RESULTS, files[files.length - 1]);
}

function build(): void {
  const file = resultPath();
  const saved = JSON.parse(readFileSync(file, 'utf8')) as SavedFile;
  const runs: SavedRun[] = saved.runs.map((r) => ({
    fixture: r.fixture,
    index: r.index,
    narration: r.narration,
    judge: r.judge ? { scores: r.judge.scores } : null,
  }));
  const seed = Number(process.env.CALIBRATION_SEED ?? 1);
  const items = pickSample(runs, SAMPLE_QUOTA, seed);

  const findings = Object.fromEntries(FIXTURES.map((f) => [f.name, f.findingsMessage]));
  mkdirSync(DIR, { recursive: true });
  writeFileSync(SHEET, buildSheet(items, findings));
  const key: KeyFile = {
    resultFile: path.basename(file),
    seed,
    items: items.map(({ id, fixture, index, judgeScores }) => ({ id, fixture, index, judgeScores })),
  };
  writeFileSync(KEY, JSON.stringify(key, null, 2));

  // Never overwrite scores a person has already entered, unless the run is forced.
  const hasRows =
    existsSync(CSV) &&
    readFileSync(CSV, 'utf8')
      .split('\n')
      .slice(1)
      .some((l) => /\d/.test(l));
  if (!hasRows || process.env.EVAL_FORCE === '1') {
    writeFileSync(CSV, blankScoresCsv(items.map((i) => i.id)));
    say(`wrote ${CSV} (blank)`);
  } else {
    say(`${CSV} already has scores; left as is (set EVAL_FORCE=1 to replace it)`);
  }
  say(`sheet: ${SHEET}\n${items.length} recaps from ${path.basename(file)}, seed ${seed}`);
}

/** A pass/fail table at one judge pass line: the person's rule is 5 = pass. */
function binaryTable(human: Map<string, JudgeScores>, judge: Map<string, JudgeScores>, judgePassAt: number): string {
  const stats = compareBinary(human, judge, judgePassAt);
  const rows = RUBRIC.map((d) => {
    const s = stats[d.id];
    const kappa = s.kappa === null ? 'n/a (one side never varies)' : s.kappa.toFixed(2);
    return `| ${d.id} | ${s.bothPass} | ${s.bothFail} | ${s.falseFail} | ${s.falsePass} | ${(s.agreement * 100).toFixed(0)}% | ${kappa} |`;
  });
  return [
    `Pass/fail, judge passes at ${judgePassAt} and above (person passes at ${HUMAN_PASS_AT}):`,
    '',
    '| dimension | both pass | both fail | judge fails, person passes | judge passes, person fails | agreement | kappa |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...rows,
  ].join('\n');
}

function score(): void {
  const key = JSON.parse(readFileSync(KEY, 'utf8')) as KeyFile;
  const ids = key.items.map((i) => i.id);
  const human = parseHumanScores(readFileSync(CSV, 'utf8'), ids);
  const judge = new Map(key.items.map((i) => [i.id, i.judgeScores]));
  const result = compare(human, judge);
  const misses = missesTarget(result);
  const constant = constantHumanDimensions(human);

  const rows = RUBRIC.map((d) => {
    const s = result.dimensions[d.id];
    return `| ${d.id} | ${(s.exact * 100).toFixed(0)}% | ${(s.withinOne * 100).toFixed(0)}% | ${s.meanDiff.toFixed(2)} | ${s.kappa.toFixed(2)} | ${s.quadraticKappa.toFixed(2)} |`;
  });
  const overall = `overall (weighted): judge minus human ${result.overall.meanDiff.toFixed(2)}, Spearman ${result.overall.spearman === null ? 'n/a' : result.overall.spearman.toFixed(2)}`;
  const verdict = misses.length === 0 ? 'CALIBRATED' : `NOT CALIBRATED: ${misses.join('; ')}`;
  const warning =
    constant.length === 0
      ? []
      : [
          `Warning: the person gave the same score on every recap for ${constant.join(', ')}. Their kappa is 0 by construction and says nothing about the judge. Read the pass/fail tables for those dimensions.`,
        ];
  const text = [
    `Judge calibration on ${result.n} recaps (file ${path.basename(CSV)}, result ${key.resultFile}, seed ${key.seed})`,
    '',
    binaryTable(human, judge, 5),
    '',
    binaryTable(human, judge, 4),
    '',
    '5-level scores (kept for reference; see the warning above):',
    '',
    '| dimension | exact | within 1 | judge minus human | kappa | quadratic kappa |',
    '| --- | --- | --- | --- | --- | --- |',
    ...rows,
    '',
    overall,
    ...warning.flatMap((w) => ['', w]),
    '',
    verdict,
  ].join('\n');
  say(text);

  mkdirSync(DIR, { recursive: true });
  writeFileSync(
    REPORT,
    JSON.stringify(
      {
        n: result.n,
        scoreFile: path.basename(CSV),
        resultFile: key.resultFile,
        binary: { judgeAt5: compareBinary(human, judge, 5), judgeAt4: compareBinary(human, judge, 4) },
        constantHumanDimensions: constant,
        result,
        misses,
      },
      null,
      2,
    ),
  );
}

/** Loads the sample key and the human score file, and the judge's quotes from the saved result. */
function loadCalibration(scoreFile: string) {
  const key = JSON.parse(readFileSync(KEY, 'utf8')) as KeyFile;
  const ids = key.items.map((i) => i.id);
  const human = parseHumanScores(readFileSync(scoreFile, 'utf8'), ids);
  const judge = new Map(key.items.map((i) => [i.id, i.judgeScores]));
  const saved = JSON.parse(readFileSync(path.join(RESULTS, key.resultFile), 'utf8')) as {
    runs: {
      fixture: string;
      index: number;
      narration: string;
      judge: { evidence?: Record<string, string>; reasons?: Record<string, string> } | null;
    }[];
  };
  const runFor = (id: string) => {
    const item = key.items.find((i) => i.id === id)!;
    return saved.runs.find((r) => r.fixture === item.fixture && r.index === item.index)!;
  };
  return { key, ids, human, judge, runFor };
}

function secondLook(): void {
  const { key, human, judge, runFor } = loadCalibration(V1);
  const cells = selectSecondLook(human, judge);
  const open = cells.filter((c) => !SEEDED_RULINGS.has(cellKey(c.id, c.dimension)));

  const entries: SecondLookEntry[] = [];
  for (const id of [...new Set(open.map((c) => c.id))]) {
    const run = runFor(id);
    const item = key.items.find((i) => i.id === id)!;
    const findings = FIXTURES.find((f) => f.name === item.fixture)!.findingsMessage;
    entries.push({
      id,
      findings,
      narration: run.narration,
      cells: open
        .filter((c) => c.id === id)
        .map((c) => ({
          dimension: c.dimension,
          human: c.human,
          judge: c.judge,
          quote: run.judge?.evidence?.[c.dimension] ?? '(no quote saved)',
          reason: run.judge?.reasons?.[c.dimension],
        })),
    });
  }

  mkdirSync(DIR, { recursive: true });
  writeFileSync(SECOND_MD, buildSecondLookSheet(entries));
  if (existsSync(SECOND_CSV) && process.env.EVAL_FORCE !== '1') {
    say(`${SECOND_CSV} already exists; left as is (set EVAL_FORCE=1 to rebuild it)`);
  } else {
    writeFileSync(SECOND_CSV, blankVerdictsCsv(cells, SEEDED_RULINGS));
    say(`wrote ${SECOND_CSV}`);
  }
  say(
    `second look: ${open.length} open cells on ${entries.length} recaps (${cells.length - open.length} ruled: ${[...SEEDED_RULINGS.keys()].join(', ')})\nsheet: ${SECOND_MD}`,
  );
}

function apply(): void {
  const { key, ids, human, judge } = loadCalibration(V1);
  const cells = selectSecondLook(human, judge);
  const verdicts = parseVerdicts(readFileSync(SECOND_CSV, 'utf8'), cells);
  const adjusted = applyVerdicts(human, judge, cells, verdicts);
  const changed = cells.filter((c) => verdicts.get(cellKey(c.id, c.dimension)) === 'judge');
  writeFileSync(V2, scoresCsv(adjusted, ids));
  say(
    `wrote ${V2}: ${changed.length} cells changed to the judge's score${changed.length ? ` (${changed.map((c) => `${c.id} ${c.dimension} ${c.human} to ${c.judge}`).join('; ')})` : ''}\nresult ${key.resultFile}`,
  );
}

const describeCalibration = ['build', 'score', 'secondlook', 'apply'].includes(MODE ?? '') ? describe : describe.skip;

describeCalibration('judge calibration', () => {
  test(`RUN_CALIBRATION=${MODE}`, () => {
    if (MODE === 'build') build();
    else if (MODE === 'score') score();
    else if (MODE === 'secondlook') secondLook();
    else apply();
  });
});
