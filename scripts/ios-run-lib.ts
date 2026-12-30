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

interface ReportedTest {
  outcome: keyof RunCounts;
  /** Whether every attempt really passed, whatever the outcome says. */
  passed: boolean;
}

function list(value: unknown): any[] {
  if (!Array.isArray(value)) throw new Error('not a list');
  return value;
}

/** Every test in the report, from all levels of nested suites. Throws on a shape it doesn't know. */
function reportedTests(suites: unknown): ReportedTest[] {
  return list(suites).flatMap((suite) => [
    ...list(suite.specs)
      .flatMap((spec) => list(spec.tests))
      .map(({ status, results }) => {
        const attempts = list(results).map((result) => result.status);
        if (!attempts.every((attempt) => typeof attempt === 'string')) throw new Error('not a status');
        return { outcome: status, passed: attempts.length > 0 && attempts.every((attempt) => attempt === 'passed') };
      }),
    ...reportedTests(suite.suites ?? []),
  ]);
}

function readCounts({ expected, unexpected, flaky, skipped }: any): RunCounts {
  const valid = [expected, unexpected, flaky, skipped].every((n) => Number.isInteger(n) && n >= 0);
  if (!valid) throw new Error('not a count');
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

/**
 * Judges a finished run by its exit code and JSON report (null when there is none). The exit code alone
 * isn't enough: a run with a flaky or skipped test exits 0. Nor are the totals: a test marked
 * `test.fail()` that fails counts as "expected". So every test is checked, and the tests must add up to
 * the totals, or some of them were missed.
 */
export function judgeRun(exitCode: number | null, reportText: string | null): RunVerdict {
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

/** One recorded pass. It goes into pull requests, so it holds no paths and no device IDs. */
export interface RunRecord {
  commit: string;
  tree: string;
  /** ISO 8601, UTC */
  finishedAt: string;
  counts: RunCounts;
  simulator: Simulator;
}

/**
 * Where the pass for a git tree is kept. It is named after the tree, not the commit, so amending only the
 * message keeps the pass. The common git directory is shared by all worktrees and never committed.
 */
export function recordPath(gitCommonDir: string, tree: string): string {
  return join(gitCommonDir, 'ios-ui-passes', `${tree}.json`);
}

/** The text to paste into the pull request. */
export function formatSummary({ commit, tree, finishedAt, counts, simulator }: RunRecord): string {
  return [
    'Local iOS run: the entire UI suite passed (`npm run test:ios:record`).',
    '',
    `- Commit: ${commit}`,
    `- Tree: ${tree}`,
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
  /** Whether the pushed commit's tree has a recorded pass. */
  hasRecord: boolean;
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
  if (facts.hasRecord) return { action: 'allow', reason: 'these files have a recorded iOS run' };
  const more = covered.length > 1 ? ` and ${covered.length - 1} more` : '';
  return {
    action: stop,
    reason:
      `it changes ${covered[0]}${more}, and these files have no recorded iOS run. ` +
      'From test/mobilewright/, run: npm run test:ios:record',
  };
}
