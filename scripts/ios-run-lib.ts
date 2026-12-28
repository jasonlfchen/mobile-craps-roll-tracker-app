// Pure helpers for scripts/ios-run.ts: they judge a run of the iOS UI suite and describe its record. No
// I/O, so they are unit-tested in scripts/ios-run-lib.test.ts. Plain, erasable TypeScript only: Node runs
// this file directly (type stripping), with no build step.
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
