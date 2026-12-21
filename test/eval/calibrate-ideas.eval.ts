/**
 * Calibration of the strategy-ideas judge. Runs only with RUN_IDEAS_CALIBRATION set, and never calls
 * the API.
 *   RUN_IDEAS_CALIBRATION=build       picks 30 runs from a saved ideas result and writes the scoring sheet
 *   RUN_IDEAS_CALIBRATION=score       compares a score file with the judge (HUMAN_SCORES, default human-scores.csv)
 *   RUN_IDEAS_CALIBRATION=secondlook  writes disagreements of 2+ points to second-look.md and .csv, from
 *                                     human-scores.v1.csv. Shows the judge's quote, so it is not blind.
 *   RUN_IDEAS_CALIBRATION=apply       reads second-look.csv and writes human-scores.v2.csv from v1
 * Optional: EVAL_RESULT=<path> (default the newest live ideas result), CALIBRATION_SEED=<n> (default 1),
 * EVAL_FORCE=1 (let build replace a score file that already has rows).
 * Files go to test/eval/calibration/ideas/, which is gitignored. See test/eval/README.md.
 */
import { execSync } from 'child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';

import {
  applyVerdicts,
  blankScoresCsv,
  blankVerdictsCsv,
  buildSecondLookSheet,
  cellKey,
  compare,
  compareBinary,
  constantHumanDimensions,
  KAPPA_TARGET,
  missesTarget,
  parseHumanScores,
  parseVerdicts,
  scoresCsv,
  selectSecondLook,
  type SecondLookEntry,
} from './lib/eval-calibration';
import {
  buildIdeasSheet,
  failAgreement,
  IDEAS_CALIBRATION_RUBRIC,
  ideasText,
  pickIdeasSample,
  type SavedIdeasRun,
  type ShownIdea,
} from './lib/ideas-calibration';
import { IDEAS_RUBRIC, type IdeasScores } from './lib/ideas-judge';
import { IDEAS_FIXTURES } from './ideas-fixtures';

const MODE = process.env.RUN_IDEAS_CALIBRATION;
const RUBRIC = IDEAS_CALIBRATION_RUBRIC;

/** Jest buffers console.log, so the runner writes its output straight to stdout. */
const say = (text: string): void => {
  process.stdout.write(`${text}\n`);
};
const RESULTS = path.join(__dirname, 'results');
const DIR = path.join(__dirname, 'calibration', 'ideas');
const SHEET = path.join(DIR, 'sheet.md');
const CSV = path.join(DIR, process.env.HUMAN_SCORES ?? 'human-scores.csv');
const KEY = path.join(DIR, 'key.json');
const REPORT = path.join(DIR, 'report.json');
const V1 = path.join(DIR, 'human-scores.v1.csv');
const V2 = path.join(DIR, 'human-scores.v2.csv');
const SECOND_MD = path.join(DIR, 'second-look.md');
const SECOND_CSV = path.join(DIR, 'second-look.csv');
/** The person passes a dimension at 4 and up, as the judge's mean bar does. */
const HUMAN_PASS_AT = 4;

type SavedFile = {
  payloadTexts?: Record<string, string>;
  runs: (SavedIdeasRun & {
    judge: { scores: IdeasScores; evidence?: Record<string, string>; reasons?: Record<string, string> } | null;
  })[];
};

type KeyFile = {
  resultFile: string;
  seed: number;
  /** Where the stats came from: saved with the result, or rebuilt from the fixtures at this commit. */
  statsSource: string;
  stats: Record<string, string>;
  items: { id: string; fixture: string; index: number; judgeScores: IdeasScores }[];
};

/** The newest live ideas result: names are timestamps, so the last one in sort order is the newest. */
function resultPath(): string {
  if (process.env.EVAL_RESULT) return path.resolve(process.env.EVAL_RESULT);
  const files = readdirSync(RESULTS)
    .filter((f) => f.startsWith('ideas-') && f.endsWith('.json') && !f.endsWith('-dry.json'))
    .sort();
  if (files.length === 0) throw new Error('no live ideas result in test/eval/results');
  return path.join(RESULTS, files[files.length - 1]);
}

const commit = (): string => {
  try {
    return execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
};

function build(): void {
  const file = resultPath();
  const saved = JSON.parse(readFileSync(file, 'utf8')) as SavedFile;
  const seed = Number(process.env.CALIBRATION_SEED ?? 1);
  const runs: SavedIdeasRun[] = saved.runs.map((r) => ({
    fixture: r.fixture,
    index: r.index,
    ideas: r.ideas.map(({ name, bets, rationale }): ShownIdea => ({ name, bets, rationale })),
    judge: r.judge ? { scores: r.judge.scores } : null,
  }));
  const items = pickIdeasSample(runs, seed);

  // Older results did not save the stats the judge saw; they are rebuilt from the fixtures, which is
  // only right if the payload code has not changed since that run.
  const stats = saved.payloadTexts ?? Object.fromEntries(IDEAS_FIXTURES.map((f) => [f.name, f.payloadText]));
  const statsSource = saved.payloadTexts ? 'saved with the result' : `rebuilt from the fixtures at commit ${commit()}`;

  mkdirSync(DIR, { recursive: true });
  writeFileSync(SHEET, buildIdeasSheet(items, stats));
  const key: KeyFile = {
    resultFile: path.basename(file),
    seed,
    statsSource,
    stats,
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
    writeFileSync(
      CSV,
      blankScoresCsv(
        items.map((i) => i.id),
        RUBRIC,
      ),
    );
    say(`wrote ${CSV} (blank)`);
  } else {
    say(`${CSV} already has scores; left as is (set EVAL_FORCE=1 to replace it)`);
  }
  const failures = items.filter((i) => i.judgeScores.accuracy <= 2 || i.judgeScores.honesty <= 2).length;
  say(
    `sheet: ${SHEET}\n${items.length} runs from ${path.basename(file)}, seed ${seed}, ${failures} the judge failed\nstats ${statsSource}`,
  );
}

function binaryTable(human: Map<string, IdeasScores>, judge: Map<string, IdeasScores>, judgePassAt: number): string {
  const stats = compareBinary(human, judge, judgePassAt, RUBRIC, HUMAN_PASS_AT);
  const rows = IDEAS_RUBRIC.map((d) => {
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

function loadKey(scoreFile: string) {
  const key = JSON.parse(readFileSync(KEY, 'utf8')) as KeyFile;
  const ids = key.items.map((i) => i.id);
  const human = parseHumanScores(readFileSync(scoreFile, 'utf8'), ids, RUBRIC);
  const judge = new Map(key.items.map((i) => [i.id, i.judgeScores]));
  return { key, ids, human, judge };
}

function score(): void {
  const { key, human, judge } = loadKey(CSV);
  const result = compare(human, judge, RUBRIC);
  const misses = missesTarget(result, RUBRIC);
  const constant = constantHumanDimensions(human, RUBRIC);
  const fails = failAgreement(human, judge);

  const rows = IDEAS_RUBRIC.map((d) => {
    const s = result.dimensions[d.id];
    return `| ${d.id} | ${(s.exact * 100).toFixed(0)}% | ${(s.withinOne * 100).toFixed(0)}% | ${s.meanDiff.toFixed(2)} | ${s.kappa.toFixed(2)} | ${s.quadraticKappa.toFixed(2)} |`;
  });
  const spearman = result.overall.spearman === null ? 'n/a' : result.overall.spearman.toFixed(2);
  const verdict = misses.length === 0 ? 'CALIBRATED' : `NOT CALIBRATED: ${misses.join('; ')}`;
  const failVerdict =
    fails.judgePassesPersonFails === 0
      ? 'The judge passed no run you failed.'
      : `The judge passed ${fails.judgePassesPersonFails} run(s) you failed: the eval would have let those wrong claims through.`;
  const text = [
    `Ideas judge calibration on ${result.n} runs (file ${path.basename(CSV)}, result ${key.resultFile}, seed ${key.seed})`,
    '',
    'Run fails (accuracy or honesty at 2 or lower), the decision the eval acts on:',
    '',
    '| both fail | both pass | judge fails, person passes | judge passes, person fails | agreement |',
    '| --- | --- | --- | --- | --- |',
    `| ${fails.bothFail} | ${fails.bothPass} | ${fails.judgeFailsPersonPasses} | ${fails.judgePassesPersonFails} | ${(fails.agreement * 100).toFixed(0)}% |`,
    '',
    failVerdict,
    '',
    '1 to 5 scores:',
    '',
    '| dimension | exact | within 1 | judge minus human | kappa | quadratic kappa |',
    '| --- | --- | --- | --- | --- | --- |',
    ...rows,
    '',
    `overall (weighted): judge minus human ${result.overall.meanDiff.toFixed(2)}, Spearman ${spearman}`,
    '',
    binaryTable(human, judge, 4),
    ...(constant.length === 0
      ? []
      : [
          '',
          `Warning: you gave the same score on every run for ${constant.join(', ')}. Kappa says nothing about the judge there.`,
        ]),
    '',
    `${verdict} (target: quadratic kappa at least ${KAPPA_TARGET} on every dimension)`,
  ].join('\n');
  say(text);

  writeFileSync(
    REPORT,
    JSON.stringify(
      {
        n: result.n,
        scoreFile: path.basename(CSV),
        resultFile: key.resultFile,
        failAgreement: fails,
        binaryJudgeAt4: compareBinary(human, judge, 4, RUBRIC, HUMAN_PASS_AT),
        constantHumanDimensions: constant,
        result,
        misses,
      },
      null,
      2,
    ),
  );
  // The first scored file is kept as v1: the blind figure the second look starts from.
  if (path.basename(CSV) === 'human-scores.csv' && !existsSync(V1)) {
    copyFileSync(CSV, V1);
    say(`kept a copy as ${V1}`);
  }
}

function runsFor(key: KeyFile) {
  const saved = JSON.parse(readFileSync(path.join(RESULTS, key.resultFile), 'utf8')) as SavedFile;
  return (id: string) => {
    const item = key.items.find((i) => i.id === id)!;
    return saved.runs.find((r) => r.fixture === item.fixture && r.index === item.index)!;
  };
}

function secondLook(): void {
  const { key, human, judge } = loadKey(V1);
  const runFor = runsFor(key);
  const cells = selectSecondLook(human, judge, 2, RUBRIC);
  const entries: SecondLookEntry[] = [...new Set(cells.map((c) => c.id))].map((id) => {
    const run = runFor(id);
    const item = key.items.find((i) => i.id === id)!;
    return {
      id,
      findings: key.stats[item.fixture],
      narration: ideasText(run.ideas),
      sourceLabel: 'Stats the ideas were based on',
      textLabel: 'Ideas',
      cells: cells
        .filter((c) => c.id === id)
        .map((c) => ({
          dimension: c.dimension,
          human: c.human,
          judge: c.judge,
          quote: run.judge?.evidence?.[c.dimension] ?? '(no quote saved)',
          reason: run.judge?.reasons?.[c.dimension],
        })),
    };
  });

  writeFileSync(SECOND_MD, buildSecondLookSheet(entries));
  if (existsSync(SECOND_CSV) && process.env.EVAL_FORCE !== '1') {
    say(`${SECOND_CSV} already exists; left as is (set EVAL_FORCE=1 to rebuild it)`);
  } else {
    writeFileSync(SECOND_CSV, blankVerdictsCsv(cells));
    say(`wrote ${SECOND_CSV}`);
  }
  say(`second look: ${cells.length} cells on ${entries.length} runs\nsheet: ${SECOND_MD}`);
}

function apply(): void {
  const { key, ids, human, judge } = loadKey(V1);
  const cells = selectSecondLook(human, judge, 2, RUBRIC);
  const verdicts = parseVerdicts(readFileSync(SECOND_CSV, 'utf8'), cells);
  const adjusted = applyVerdicts(human, judge, cells, verdicts);
  const changed = cells.filter((c) => verdicts.get(cellKey(c.id, c.dimension)) === 'judge');
  writeFileSync(V2, scoresCsv(adjusted, ids, RUBRIC));
  say(
    `wrote ${V2}: ${changed.length} cells changed to the judge's score${changed.length ? ` (${changed.map((c) => `${c.id} ${c.dimension} ${c.human} to ${c.judge}`).join('; ')})` : ''}\nresult ${key.resultFile}`,
  );
}

const describeCalibration = ['build', 'score', 'secondlook', 'apply'].includes(MODE ?? '') ? describe : describe.skip;

describeCalibration('ideas judge calibration', () => {
  test(`RUN_IDEAS_CALIBRATION=${MODE}`, () => {
    if (MODE === 'build') build();
    else if (MODE === 'score') score();
    else if (MODE === 'secondlook') secondLook();
    else apply();
  });
});
