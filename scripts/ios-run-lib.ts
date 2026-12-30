// Pure helpers for scripts/ios-run.ts, which records a pass of the iOS UI suite, and for
// scripts/ios-pre-push.ts, which checks for one. No I/O, so they are unit-tested in
// scripts/ios-run-lib.test.ts. Plain, erasable TypeScript only: Node runs this file directly (type
// stripping), with no build step.
import { join } from 'node:path';

/** How many tests ended each way, under the names the JSON report uses. */
export interface RunCounts {
  expected: number;
  unexpected: number;
  flaky: number;
  skipped: number;
}

export interface RunVerdict {
  /** The report's own totals. Null when the report is missing or can't be read. */
  counts: RunCounts | null;
  /**
   * How many tests did not pass, as far as the report can be read. Above zero, the run also disproves an
   * earlier pass of the same files.
   */
  notPassed: number;
  /** Why the run isn't a pass. Empty for a pass. */
  problems: string[];
}

/** A test, named by its place and full title. */
export interface TestId {
  /** File and line, as `mobilewright test` takes them: "tests/roll.spec.ts:20". Tests in a loop share one. */
  place: string;
  /** After the names of its describe blocks, so no two tests in a file have the same one. */
  title: string;
}

/** A test as Mobilewright lists it. */
export interface ListedTest extends TestId {
  column: number;
  /** Each with its @. */
  tags: string[];
}

interface ReportedTest extends TestId {
  outcome: keyof RunCounts;
  /** Whether every attempt really passed, whatever the outcome says. */
  passed: boolean;
}

function list(value: unknown): any[] {
  if (!Array.isArray(value)) throw new Error('not a list');
  return value;
}

/**
 * Every test in a JSON report, from all levels of nested suites, with its entry in the report. The outermost
 * suites are the files, and the others are describe blocks. Throws on a shape it doesn't know.
 */
function testsIn(suites: unknown, groups: string[] | null = null): { test: ListedTest; entry: any }[] {
  return list(suites).flatMap((suite) => {
    const names = groups ? [...groups, suite.title] : [];
    const here = list(suite.specs).flatMap(({ file, line, column, title, tags, tests }) => {
      const known = [...names, file, title, ...list(tags)].every(isText) && [line, column].every(isCount);
      if (!known) throw new Error('not a test');
      const test = {
        place: `tests/${file}:${line}`,
        column,
        title: [...names, title].join(' › '),
        tags: tags.map((tag: string) => `@${tag}`),
      };
      return list(tests).map((entry) => ({ test, entry }));
    });
    return [...here, ...testsIn(suite.suites ?? [], names)];
  });
}

/** Every test in the suite, from `mobilewright test --list --reporter=json`. Throws if it can't be read in full. */
export function readInventory(text: string): ListedTest[] {
  const { suites, errors } = JSON.parse(text);
  const tests = testsIn(suites).map(({ test }) => test);
  if (list(errors).length > 0 || tests.length === 0) throw new Error('Mobilewright could not list the tests');
  return tests;
}

function reportedTests(suites: unknown): ReportedTest[] {
  return testsIn(suites).map(({ test, entry }) => {
    const attempts = list(entry.results).map((result) => result.status);
    if (!attempts.every(isText)) throw new Error('not a status');
    const passed = attempts.length > 0 && attempts.every((attempt) => attempt === 'passed');
    return { place: test.place, title: test.title, outcome: entry.status, passed };
  });
}

const isText = (value: unknown): value is string => typeof value === 'string' && value !== '';
const isCount = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0;

function readCounts({ expected, unexpected, flaky, skipped }: any): RunCounts {
  if (![expected, unexpected, flaky, skipped].every(isCount)) throw new Error('not a count');
  return { expected, unexpected, flaky, skipped };
}

function orNull<T>(read: () => T): T | null {
  try {
    return read();
  } catch {
    return null;
  }
}

/** The report's parts. Each is null when it can't be read, because the others can still show a failed test. */
function parseReport(text: string | null) {
  const report = orNull(() => JSON.parse(text ?? ''));
  return {
    counts: orNull(() => readCounts(report.stats)),
    errors: orNull(() => list(report.errors).length),
    tests: orNull(() => reportedTests(report.suites)),
  };
}

const nameOf = ({ place, title }: TestId) => `${place} ${title}`;

/** The tests in `these` that aren't in `others`. One that is there twice must be there twice in both. */
function missingFrom(others: TestId[], these: TestId[]): string[] {
  const left = others.map(nameOf);
  return these.map(nameOf).filter((name) => {
    const found = left.indexOf(name);
    if (found >= 0) left.splice(found, 1);
    return found < 0;
  });
}

/**
 * Judges a finished run by its exit code and JSON report (null when there is none). The exit code alone
 * isn't enough: a run with a flaky or skipped test exits 0. Nor are the totals: a test marked
 * `test.fail()` that fails counts as "expected". So every test is checked, and the tests must add up to
 * the totals, or some of them were missed. They must also be exactly the `expected` ones, for a full run
 * too, so a test that was dropped or added shows.
 */
export function judgeRun(exitCode: number | null, reportText: string | null, expected: TestId[]): RunVerdict {
  const problems: string[] = [];
  if (exitCode !== 0) problems.push(`the suite exited with ${exitCode ?? 'a signal'}`);
  const { counts, errors, tests } = parseReport(reportText);
  // The tests and the totals can disagree. Either alone is evidence, so the one that shows more counts.
  const notPassed = Math.max(
    tests?.filter((test) => test.outcome !== 'expected' || !test.passed).length ?? 0,
    counts ? counts.unexpected + counts.flaky + counts.skipped : 0,
  );
  if (!counts || !tests || errors === null) {
    return { counts: null, notPassed, problems: [...problems, 'the JSON report is missing or broken'] };
  }

  const expectedFailures = tests.filter((test) => test.outcome === 'expected' && !test.passed).length;
  const outcomes = Object.keys(counts) as (keyof RunCounts)[];
  const addsUp =
    tests.every((test) => outcomes.includes(test.outcome)) &&
    outcomes.every((outcome) => tests.filter((test) => test.outcome === outcome).length === counts[outcome]);

  if (counts.expected === 0) problems.push('no test passed');
  if (expectedFailures > 0) problems.push(`${expectedFailures} failed as expected, which is not a pass`);
  if (counts.unexpected > 0) problems.push(`${counts.unexpected} failed`);
  if (counts.flaky > 0) problems.push(`${counts.flaky} flaky`);
  if (counts.skipped > 0) problems.push(`${counts.skipped} skipped`);
  if (errors > 0) problems.push(`${errors} error(s) outside the tests`);
  if (!addsUp) problems.push("the report's tests don't add up to its totals");
  const missing = missingFrom(tests, expected);
  const extra = missingFrom(expected, tests);
  if (missing.length > 0) problems.push(`selected but not run: ${missing.join(', ')}`);
  if (extra.length > 0) problems.push(`run but not selected: ${extra.join(', ')}`);
  return { counts, notPassed, problems };
}

/**
 * Why Metro can't be trusted to serve the checkout at `root`, or null when it does. `header` is the
 * X-React-Native-Project-Root header of its /status reply, which Expo writes with encodeURI.
 */
export function metroProblem(header: string | null, root: string, realPath: (path: string) => string): string | null {
  if (!header) return "Metro on 8081 doesn't say which folder it serves";
  try {
    if (realPath(decodeURI(header)) === realPath(root)) return null;
  } catch {
    // A malformed header or a folder that doesn't exist here: not this checkout.
  }
  return 'Metro on 8081 serves another folder, not this checkout';
}

export interface Simulator {
  model: string;
  ios: string;
}

/**
 * The model and iOS version of the simulator `udid`, from `xcrun simctl list devices --json`. The model
 * comes from the device type, not the name, which its owner chose.
 */
export function describeSimulator(simctlJson: string, udid: string): Simulator {
  const { devices } = JSON.parse(simctlJson) as {
    devices: Record<string, { udid: string; deviceTypeIdentifier?: string }[]>;
  };
  for (const [runtime, list] of Object.entries(devices)) {
    const device = list.find((d) => d.udid === udid);
    if (!device) continue;
    return {
      model: device.deviceTypeIdentifier?.split('.').pop()?.replaceAll('-', ' ') ?? 'unknown',
      ios: /\.iOS-([\d-]+)$/.exec(runtime)?.[1].replaceAll('-', '.') ?? 'unknown',
    };
  }
  return { model: 'unknown', ios: 'unknown' };
}

export interface SelectedTest extends TestId {
  reason: string;
}

/** The tests a change needs, from scripts/ios-select-lib.ts. A full run has one reason for all of them. */
export type Selection = { kind: 'short'; tests: SelectedTest[] } | { kind: 'full'; reason: string; tests: TestId[] };

export function fullSuite(reason: string, inventory: TestId[]): Selection & { kind: 'full' } {
  return { kind: 'full', reason, tests: inventory.map(({ place, title }) => ({ place, title })) };
}

/** A run of the ui-tests workflow that GitHub started on its schedule. */
export interface Nightly {
  id: number;
  created_at: string;
}

/** What a run covers, and why. A short run relies on a recent nightly for the tests it leaves out. */
export type Coverage = (Selection & { kind: 'short'; nightly: Nightly }) | (Selection & { kind: 'full' });

const NIGHTLY_MAX_HOURS = 72;

/** Whether a nightly was recent enough at `now`. Its age counts from its start: a rerun tests the same commit. */
function isRecent({ created_at }: Nightly, now: Date): boolean {
  const hours = (now.getTime() - Date.parse(created_at)) / 3_600_000;
  return hours >= 0 && hours <= NIGHTLY_MAX_HOURS;
}

/** The jobs of the ui-tests workflow. A Jest test fails if one of them is gone. */
export const NIGHTLY_JOBS = ['android', 'ios'];

/**
 * The newest recent nightly whose latest attempt passed on both platforms, or null. A run can succeed without
 * that: a skipped job doesn't fail it. An attempt that reran one job also lists the other, with its result.
 */
function findNightly(read: (path: string) => string, now: Date): Nightly | null {
  const query = 'event=schedule&branch=main&status=success&per_page=20';
  const { workflow_runs: runs } = JSON.parse(read(`actions/workflows/ui-tests.yml/runs?${query}`));
  const recent = list(runs)
    .filter((run) => run.event === 'schedule' && run.head_branch === 'main' && run.conclusion === 'success')
    .filter((run) => isRecent(run, now))
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  for (const { id, run_attempt: attempt, created_at } of recent) {
    const { jobs, total_count: total } = JSON.parse(read(`actions/runs/${id}/attempts/${attempt}/jobs?per_page=100`));
    if (list(jobs).length !== total) throw new Error('not every job is listed');
    const passed = NIGHTLY_JOBS.every((name) => {
      const named = jobs.filter((job: any) => job.name === name);
      return named.length === 1 && named[0].status === 'completed' && named[0].conclusion === 'success';
    });
    if (passed) return { id, created_at };
  }
  return null;
}

/**
 * The arguments that make gh read `path` for the repo at `remote`, a GitHub URL. Both the host and the repo are
 * spelled out, because gh would otherwise let GH_HOST and GH_REPO choose. Throws on any other URL.
 */
export function gitHubArgs(remote: string, path: string): string[] {
  const url = /^(?:https:\/\/(?:[^/@]+@)?|ssh:\/\/git@|git@)github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/;
  const repo = url.exec(remote)?.[1];
  if (!repo) throw new Error('origin is not a repo on GitHub');
  return ['api', '--hostname', 'github.com', `repos/${repo}/${path}`];
}

/** Turns a short selection into a full one unless a nightly passed recently. `read` gets a path from GitHub's API. */
export function requireNightly(
  selection: Selection,
  inventory: TestId[],
  read: (path: string) => string,
  now: Date,
): Coverage {
  if (selection.kind === 'full') return selection;
  try {
    const nightly = findNightly(read, now);
    if (nightly) return { ...selection, nightly };
  } catch {
    return fullSuite("GitHub's nightlies couldn't be read", inventory);
  }
  return fullSuite(`no nightly passed on both platforms in the last ${NIGHTLY_MAX_HOURS} hours`, inventory);
}

/** What the hook needs from a recorded pass. */
export interface Pass {
  /** The entire suite, or only the @smoke tests and the tests that the change touches. */
  kind: 'full' | 'short';
  /** The commit on main that the change was compared with. */
  main: string;
}

/** One recorded pass. It goes into pull requests, so it holds no personal paths and no device IDs. */
export type RunRecord = Coverage & {
  main: string;
  commit: string;
  tree: string;
  /** ISO 8601, UTC, like finishedAt. */
  startedAt: string;
  finishedAt: string;
  counts: RunCounts;
  simulator: Simulator;
};

/**
 * Where the pass for a git tree is kept. It is named after the tree, not the commit, so amending only the
 * message keeps the pass. The common git directory is shared by all worktrees and never committed.
 */
export function recordPath(gitCommonDir: string, tree: string): string {
  return join(gitCommonDir, 'ios-ui-passes', `${tree}.json`);
}

const isSha = (value: unknown) => isText(value) && /^[0-9a-f]{40,64}$/.test(value);

/**
 * Reads a record's text. Null unless it is complete, agrees with itself and is a pass of `tree`, whose files
 * are `paths`. So a record from before there were kinds counts as missing. It needs no packages, so that the
 * hook can use it, which also means that it can't tell whether the right tests were selected.
 */
export function readPass(text: string, tree: string, paths: string[]): Pass | null {
  return orNull(() => {
    const record: RunRecord = JSON.parse(text);
    const { kind, main, simulator } = record;
    const tests: SelectedTest[] = list(record.tests);
    const counts = readCounts(record.counts);
    const [start, end] = [record.startedAt, record.finishedAt].map((time) => Date.parse(time));

    const specs = paths.filter((path) => /^test\/mobilewright\/tests\/.+\.spec\.ts$/.test(path));
    const used = tests.map(({ place }) => `test/mobilewright/${/^(.+):[1-9]\d*$/.exec(place)?.[1]}`);
    const isPass =
      record.tree === tree &&
      [tree, main, record.commit].every(isSha) &&
      start <= end &&
      [simulator.model, simulator.ios].every(isText) &&
      tests.length > 0 &&
      tests.every((test) => isText(test.title)) &&
      new Set(tests.map(nameOf)).size === tests.length &&
      used.every((path) => specs.includes(path)) &&
      counts.expected === tests.length &&
      counts.unexpected + counts.flaky + counts.skipped === 0;
    const isExplained =
      record.kind === 'full'
        ? isText(record.reason) && !('nightly' in record) && specs.every((path) => used.includes(path))
        : record.kind === 'short' &&
          !('reason' in record) &&
          tests.every((test) => isText(test.reason)) &&
          tests.some((test) => test.reason === '@smoke') &&
          isCount(record.nightly.id) &&
          isRecent(record.nightly, new Date(start));
    return isPass && isExplained ? { kind, main } : null;
  });
}

/** Whether to write a pass over an earlier one for the same files: a short one never replaces a full one. */
export function replaces(kind: Pass['kind'], earlier: Pass | null): boolean {
  return kind === 'full' || earlier?.kind !== 'full';
}

/** Both texts start with the kind, so a short run can't pass for a full one. */
function heading({ kind }: Coverage): string {
  const what = kind === 'full' ? 'the entire UI suite' : 'the `@smoke` tests and every test the change touches';
  return `Local iOS run, ${kind.toUpperCase()}: ${what}`;
}

/** The tests and why: one reason for a full run, and one for each test of a short run. */
function formatChoice(coverage: Coverage): string[] {
  const line = ({ place, title }: TestId) => `  - \`${place}\` ${title.replaceAll('`', '')}`;
  const selected = `- Selected: ${coverage.tests.length}`;
  if (coverage.kind === 'full') {
    return [`- Why the entire suite: ${coverage.reason}`, selected, ...coverage.tests.map(line)];
  }
  const { nightly, tests } = coverage;
  return [
    `- Last nightly that passed on both platforms: ${nightly.id}, created ${nightly.created_at}`,
    selected,
    ...tests.map((test) => `${line(test)} (${test.reason})`),
  ];
}

/** The places to give to `mobilewright test`, each once. None means every test. */
export function placesToRun({ kind, tests }: Coverage): string[] {
  return kind === 'full' ? [] : [...new Set(tests.map((test) => test.place))];
}

/** What `--list` prints, and what a run prints before it starts. */
export function formatPlan(coverage: Coverage, commit: string, main: string): string {
  const places = placesToRun(coverage);
  return [
    `${heading(coverage)}.`,
    '',
    `- Commit: ${commit}`,
    `- Compared with main: ${main}`,
    ...formatChoice(coverage),
    '',
    'The same tests on Android, from test/mobilewright/:',
    ['npm run test:android', ...(places.length > 0 ? ['--', ...places] : [])].join(' '),
  ].join('\n');
}

/** The text to paste into the pull request. */
export function formatSummary(record: RunRecord): string {
  const { main, commit, tree, finishedAt, counts, simulator } = record;
  return [
    `${heading(record)} passed (\`npm run test:ios:record\`).`,
    '',
    `- Commit: ${commit}`,
    `- Tree: ${tree}`,
    `- Compared with main: ${main}`,
    ...formatChoice(record),
    `- Finished: ${finishedAt}`,
    `- Tests: ${counts.expected} passed, ${counts.unexpected} failed, ${counts.flaky} flaky, ${counts.skipped} skipped`,
    `- Simulator: ${simulator.model}, iOS ${simulator.ios}`,
    '- Not confirmed by the command: that `node_modules` and the installed dev build match this commit.',
  ].join('\n');
}

/**
 * The `push` paths of .github/workflows/ui-tests.yml: a change to one needs a local iOS run. A Jest test
 * fails if the two lists differ, or if a pattern has a form that `isCovered` doesn't know.
 */
export const COVERED_PATHS = [
  'src/app/**',
  'src/screens/**',
  'src/components/**',
  'test/mobilewright/**',
  'app.json',
  'package-lock.json',
  '.github/workflows/ui-tests.yml',
];

/**
 * A change to one of these always needs the full suite, because every screen or test uses it. Jest tests
 * fail if a layout route is missing. The hook and scripts/ios-select-lib.ts both check this list first, so
 * they agree on every file in it, notes in a .md file included.
 */
export const ALWAYS_FULL_PATHS = [
  'app.json',
  'package-lock.json',
  'src/app/_layout.tsx',
  'src/app/(tabs)/_layout.tsx',
  'test/mobilewright/package.json',
  'test/mobilewright/package-lock.json',
  'test/mobilewright/mobilewright.config.ts',
  'test/mobilewright/tsconfig.json',
  'test/mobilewright/patches/**',
  'test/mobilewright/src/fixtures/**',
  'test/mobilewright/src/platform.ts',
];

/** Whether a repo path matches a list. A pattern is a whole folder ("folder/**") or one exact file. */
function matches(path: string, patterns: string[]): boolean {
  return patterns.some((pattern) =>
    pattern.endsWith('/**') ? path.startsWith(pattern.slice(0, -2)) : path === pattern,
  );
}

export const isCovered = (path: string) => matches(path, COVERED_PATHS);
export const isAlwaysFull = (path: string) => matches(path, ALWAYS_FULL_PATHS);

/** One line git gives a pre-push hook: push `localSha` to `remoteRef`. */
export interface PushedRef {
  localSha: string;
  remoteRef: string;
}

/**
 * Parses the lines git gives a pre-push hook: "<local ref> <local sha> <remote ref> <remote sha>". The
 * local ref is what the user typed, so it can hold spaces. Only an ASCII space separates the fields: a ref
 * name can hold other Unicode whitespace. Throws on anything else, so that a line the hook can't read
 * never passes unchecked.
 */
export function parsePushLines(input: string): PushedRef[] {
  return input
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => {
      const match = /^.+ ([0-9a-f]{40,64}) ([^ ]+) [0-9a-f]{40,64}$/s.exec(line);
      if (!match) throw new Error(`can't read this line from git: ${line}`);
      return { localSha: match[1], remoteRef: match[2] };
    });
}

export interface PushFacts {
  /** Every path that differs from the merge base with origin/main. */
  changedPaths: string[];
  /** The commit that origin/main is at. */
  main: string;
  /** The valid recorded pass for the pushed commit's tree. */
  pass: Pass | null;
}

export interface PushVerdict {
  action: 'ignore' | 'allow' | 'warn' | 'block';
  reason: string;
}

/**
 * Decides one pushed ref. `lookUp` reads the facts for a commit and throws when git can't tell. That
 * blocks too: otherwise a broken setup would look like a pass.
 */
export function judgePush({ localSha, remoteRef }: PushedRef, lookUp: (sha: string) => PushFacts): PushVerdict {
  if (/^0+$/.test(localSha)) return { action: 'ignore', reason: 'deletion' };
  if (!remoteRef.startsWith('refs/heads/')) return { action: 'ignore', reason: 'not a branch' };

  const stop = remoteRef.startsWith('refs/heads/wip/') ? 'warn' : 'block';
  let facts: PushFacts;
  try {
    facts = lookUp(localSha);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    return { action: stop, reason: `can't compare it with origin/main (${detail}). Try: git fetch origin main` };
  }
  const covered = facts.changedPaths.filter(isCovered);
  if (covered.length === 0) return { action: 'allow', reason: 'no change that needs an iOS run' };

  const { pass, main } = facts;
  const run = 'From test/mobilewright/, run: npm run test:ios:record';
  if (!pass) {
    const more = covered.length > 1 ? ` and ${covered.length - 1} more` : '';
    const reason = `it changes ${covered[0]}${more}, and these files have no valid iOS run on record. ${run}`;
    return { action: stop, reason };
  }
  if (pass.kind === 'full') return { action: 'allow', reason: 'these files have a recorded full iOS run' };

  const needsFull = facts.changedPaths.find(isAlwaysFull);
  if (needsFull) {
    const reason = `it changes ${needsFull}, which needs a full iOS run, not a short one. ${run} -- --full`;
    return { action: stop, reason };
  }
  if (pass.main !== main) {
    const reason = `the short iOS run of these files was compared with another commit on main. Update from main. ${run}`;
    return { action: stop, reason };
  }
  return { action: 'allow', reason: 'these files have a recorded short iOS run' };
}
