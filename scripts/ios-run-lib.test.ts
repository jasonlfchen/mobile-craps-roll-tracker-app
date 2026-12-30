import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  ALWAYS_FULL_PATHS,
  COVERED_PATHS,
  describeSimulator,
  formatSummary,
  isCovered,
  judgePush,
  judgeRun,
  metroProblem,
  parsePushLines,
  recordPath,
  type PushFacts,
} from './ios-run-lib';

const PASS = { expected: 36, unexpected: 0, flaky: 0, skipped: 0 };

/** One test as the JSON report of Mobilewright 1.3.0 (Playwright 1.66.0) writes it, with its attempts. */
function reported(status: string, ...attempts: unknown[]) {
  return {
    timeout: 30000,
    annotations: [],
    expectedStatus: 'passed',
    projectId: '',
    projectName: '',
    results: attempts.map((attempt, retry) => ({ workerIndex: 0, status: attempt, duration: 1, errors: [], retry })),
    status,
  };
}
const passed = reported('expected', 'passed');
const failedAsExpected = { ...reported('expected', 'failed'), expectedStatus: 'failed' };

const spec = (...tests: object[]) => ({ title: 't', ok: true, tags: [], tests, id: 'x', file: 'a.spec.ts' });

/** A report of 35 passing tests plus `last`, which sits two describe blocks deep. */
function report({ last = passed as object, stats = {}, errors = [] as unknown } = {}): string {
  const inner = { title: 'inner', file: 'a.spec.ts', line: 3, column: 8, specs: [spec(last)] };
  const group = { title: 'group', file: 'a.spec.ts', line: 2, column: 6, specs: [spec(passed)], suites: [inner] };
  const file = { title: 'a.spec.ts', file: 'a.spec.ts', column: 0, line: 0, specs: Array(34).fill(spec(passed)) };
  return JSON.stringify({ config: {}, suites: [{ ...file, suites: [group] }], errors, stats: { ...PASS, ...stats } });
}

describe('judgeRun', () => {
  test('a run where every test passed is a pass', () => {
    expect(judgeRun(0, report())).toEqual({ counts: PASS, notPassed: 0, problems: [] });
  });

  test('a failed, flaky or skipped test is refused and disproves an earlier pass, even when the suite exits 0', () => {
    const failed = report({ last: reported('unexpected', 'failed'), stats: { expected: 35, unexpected: 1 } });
    expect(judgeRun(0, failed)).toMatchObject({ notPassed: 1, problems: ['1 failed'] });
    const flaky = report({ last: reported('flaky', 'failed', 'passed'), stats: { expected: 35, flaky: 1 } });
    expect(judgeRun(0, flaky)).toMatchObject({ notPassed: 1, problems: ['1 flaky'] });
    const skipped = report({ last: reported('skipped', 'skipped'), stats: { expected: 35, skipped: 1 } });
    expect(judgeRun(0, skipped)).toMatchObject({ notPassed: 1, problems: ['1 skipped'] });
  });

  test('a test.fail() test that fails is refused and disproves an earlier pass, though the totals call it expected', () => {
    expect(judgeRun(0, report({ last: failedAsExpected }))).toEqual({
      counts: PASS,
      notPassed: 1,
      problems: ['1 failed as expected, which is not a pass'],
    });
  });

  test('an expected test passed only if it was attempted and every attempt passed', () => {
    for (const attempts of [[], ['timedOut'], ['interrupted'], ['failed', 'passed']]) {
      expect(judgeRun(0, report({ last: reported('expected', ...attempts) }))).toMatchObject({
        notPassed: 1,
        problems: ['1 failed as expected, which is not a pass'],
      });
    }
  });

  test('tests that do not add up to the totals are refused', () => {
    const problems = ["the report's tests don't add up to its totals"];
    for (const expected of [35, 37]) {
      expect(judgeRun(0, report({ stats: { expected } }))).toMatchObject({ notPassed: 0, problems });
    }
  });

  test('a test that did not pass disproves an earlier pass, whatever the totals say', () => {
    const problems = ["the report's tests don't add up to its totals"];
    for (const last of [
      reported('unexpected', 'failed'),
      reported('unexpected', 'passed'),
      reported('flaky', 'failed', 'passed'),
      reported('skipped', 'skipped'),
      reported('new outcome', 'passed'),
    ]) {
      expect(judgeRun(0, report({ last }))).toMatchObject({ notPassed: 1, problems });
    }
  });

  test('totals that show a test did not pass disprove an earlier pass, whatever the tests say', () => {
    for (const outcome of ['unexpected', 'flaky', 'skipped']) {
      expect(judgeRun(0, report({ stats: { expected: 34, [outcome]: 2 } })).notPassed).toBe(2);
      expect(judgeRun(0, report({ last: failedAsExpected, stats: { [outcome]: 2 } })).notPassed).toBe(2);
    }
  });

  test('a run with zero tests is refused', () => {
    const empty = JSON.stringify({ suites: [], errors: [], stats: { ...PASS, expected: 0 } });
    expect(judgeRun(0, empty)).toMatchObject({ notPassed: 0, problems: ['no test passed'] });
  });

  test('an error outside the tests, such as a forbidden test.only, is refused', () => {
    const problems = ['1 error(s) outside the tests'];
    expect(judgeRun(0, report({ errors: [{ message: 'boom' }] }))).toMatchObject({ notPassed: 0, problems });
  });

  test('a non-zero exit or a signal is refused, even when every test passed', () => {
    expect(judgeRun(1, report())).toMatchObject({ notPassed: 0, problems: ['the suite exited with 1'] });
    expect(judgeRun(null, report())).toMatchObject({ notPassed: 0, problems: ['the suite exited with a signal'] });
  });

  test('a report that can only be read in part still disproves an earlier pass if that part shows a failure', () => {
    const last = reported('unexpected', 'failed');
    for (const text of [
      report({ last, stats: { skipped: undefined } }),
      report({ last, errors: null }),
      JSON.stringify({ suites: null, errors: [], stats: { ...PASS, unexpected: 1 } }),
    ]) {
      const problems = ['the JSON report is missing or broken'];
      expect(judgeRun(0, text)).toEqual({ counts: null, notPassed: 1, problems });
    }
  });

  test('a missing report, or one in a shape it does not know, is refused but disproves nothing by itself', () => {
    const withSuites = (suites: unknown) => JSON.stringify({ suites, errors: [], stats: PASS });
    const broken = [
      null,
      '',
      '{"stats":',
      'null',
      '{}',
      report({ stats: { skipped: undefined } }),
      report({ stats: { flaky: '0' } }),
      report({ stats: { unexpected: -1 } }),
      report({ errors: null }),
      report({ errors: { message: 'not a list' } }),
      withSuites(undefined),
      withSuites([null]),
      withSuites([{ title: 'no specs' }]),
      withSuites([{ specs: [{ title: 'no tests' }] }]),
      withSuites([{ specs: [], suites: 'not a list' }]),
      report({ last: { status: 'expected' } }),
      report({ last: reported('expected', undefined) }),
    ];
    for (const text of broken) {
      expect(judgeRun(0, text)).toEqual({
        counts: null,
        notPassed: 0,
        problems: ['the JSON report is missing or broken'],
      });
    }
  });
});

describe('metroProblem', () => {
  // Stands in for the file system: /link points at /work/app, and only these folders exist.
  const realPath = (path: string): string => {
    const known: Record<string, string> = {
      '/work/app': '/work/app',
      '/link': '/work/app',
      '/work/other': '/work/other',
      '/my work/50% app': '/my work/50% app',
    };
    if (!known[path]) throw new Error('ENOENT');
    return known[path];
  };

  test('Metro serving this checkout is accepted, also through a symlink', () => {
    expect(metroProblem('/work/app', '/work/app', realPath)).toBeNull();
    expect(metroProblem('/work/app', '/link', realPath)).toBeNull();
    expect(metroProblem('/link', '/work/app', realPath)).toBeNull();
  });

  test('a path with spaces or a percent sign is decoded before it is compared', () => {
    expect(metroProblem('/my%20work/50%25%20app', '/my work/50% app', realPath)).toBeNull();
  });

  test('Metro serving another folder is refused', () => {
    expect(metroProblem('/work/other', '/work/app', realPath)).toContain('another folder');
  });

  test('a folder that does not exist here, or a malformed header, is refused', () => {
    expect(metroProblem('/gone', '/work/app', realPath)).toContain('another folder');
    expect(metroProblem('/work/app%', '/work/app', realPath)).toContain('another folder');
  });

  test('a missing header is refused', () => {
    expect(metroProblem(null, '/work/app', realPath)).toContain("doesn't say");
    expect(metroProblem('', '/work/app', realPath)).toContain("doesn't say");
  });
});

describe('describeSimulator', () => {
  const list = JSON.stringify({
    devices: {
      'com.apple.CoreSimulator.SimRuntime.iOS-18-2': [{ udid: 'A', name: 'Other' }],
      'com.apple.CoreSimulator.SimRuntime.iOS-26-5': [
        {
          udid: 'B',
          name: "Sam's test phone",
          deviceTypeIdentifier: 'com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro',
        },
      ],
    },
  });

  test('the model comes from the device type, not from the name its owner chose', () => {
    expect(describeSimulator(list, 'B')).toEqual({ model: 'iPhone 17 Pro', ios: '26.5' });
  });

  test('anything simctl does not say is unknown', () => {
    expect(describeSimulator(list, 'A')).toEqual({ model: 'unknown', ios: '18.2' });
    expect(describeSimulator(list, 'C')).toEqual({ model: 'unknown', ios: 'unknown' });
  });
});

test('the npm script and the hook turn type stripping on, which Node 22.12 to 22.17 need', () => {
  const { scripts } = jest.requireActual('../test/mobilewright/package.json');
  expect(scripts['test:ios:record']).toMatch(/^node --experimental-strip-types /);
  const hook = readFileSync(join(__dirname, '../.githooks/pre-push'), 'utf8');
  expect(hook).toMatch(/^exec node --experimental-strip-types /m);
});

describe('the record', () => {
  test('is named after the tree, inside the git directory', () => {
    expect(recordPath('/repo/.git', 'abc123')).toBe('/repo/.git/ios-ui-passes/abc123.json');
  });

  test('the summary gives the commit, tree, time, counts and simulator, and says what is not confirmed', () => {
    const summary = formatSummary({
      commit: 'c0ffee',
      tree: 'abc123',
      finishedAt: '2027-01-05T10:00:00.000Z',
      counts: PASS,
      simulator: { model: 'iPhone 17 Pro', ios: '26.5' },
    });
    expect(summary.split('\n').slice(2)).toEqual([
      '- Commit: c0ffee',
      '- Tree: abc123',
      '- Finished: 2027-01-05T10:00:00.000Z',
      '- Tests: 36 passed, 0 failed, 0 flaky, 0 skipped',
      '- Simulator: iPhone 17 Pro, iOS 26.5',
      '- Not confirmed by the command: that `node_modules` and the installed dev build match this commit.',
    ]);
  });
});

describe('the paths that always need the full suite', () => {
  test('include every layout route', () => {
    const routes = readdirSync(join(__dirname, '../src/app'), { recursive: true, encoding: 'utf8' });
    const layouts = routes.filter((path) => path.endsWith('_layout.tsx')).map((path) => `src/app/${path}`);
    expect(layouts.length).toBeGreaterThan(0);
    for (const layout of layouts) expect(ALWAYS_FULL_PATHS).toContain(layout);
  });
});

describe('the covered paths', () => {
  test('are exactly the push paths of the UI workflow, in a form isCovered knows', () => {
    const workflow = readFileSync(join(__dirname, '../.github/workflows/ui-tests.yml'), 'utf8');
    // Compared as text, from "push:" to the next top-level key. Anything unexpected in between, such as a
    // comment, a blank line, other quotes or a flow list, fails here instead of hiding a path.
    const pushBlocks = workflow.split('\n  push:\n').slice(1);
    expect(pushBlocks.map((block) => block.split('\npermissions:\n')[0])).toEqual([
      ['    branches: [main]', '    paths:', ...COVERED_PATHS.map((path) => `      - '${path}'`), ''].join('\n'),
    ]);
    for (const pattern of COVERED_PATHS) expect(pattern.replace(/\/\*\*$/, '')).not.toMatch(/[*?![\]{}+]/);
  });

  test('a folder covers everything below it, but not a folder whose name only starts the same', () => {
    expect(isCovered('src/screens/x')).toBe(true);
    expect(isCovered('src/screens/betting/chart.tsx')).toBe(true);
    expect(isCovered('test/mobilewright/package-lock.json')).toBe(true);
    expect(isCovered('src/screens-old/x')).toBe(false);
    expect(isCovered('old/src/screens/x')).toBe(false);
  });

  test('a file covers only itself', () => {
    expect(isCovered('package-lock.json')).toBe(true);
    expect(isCovered('app.json')).toBe(true);
    expect(isCovered('test/wdio/package-lock.json')).toBe(false);
    expect(isCovered('app.json.bak')).toBe(false);
  });
});

const SHA = 'a'.repeat(40);
const OLD = 'b'.repeat(40);
const ZERO = '0'.repeat(40);

describe('parsePushLines', () => {
  test('reads a new branch, an existing branch, a deletion, a tag and HEAD~1, in order', () => {
    const input = [
      `refs/heads/new ${SHA} refs/heads/new ${ZERO}`,
      `refs/heads/old ${SHA} refs/heads/old ${OLD}`,
      `(delete) ${ZERO} refs/heads/gone ${OLD}`,
      `refs/tags/v1 ${SHA} refs/tags/v1 ${ZERO}`,
      `HEAD~1 ${OLD} refs/heads/other ${ZERO}`,
      '',
    ].join('\n');
    expect(parsePushLines(input)).toEqual([
      { localSha: SHA, remoteRef: 'refs/heads/new' },
      { localSha: SHA, remoteRef: 'refs/heads/old' },
      { localSha: ZERO, remoteRef: 'refs/heads/gone' },
      { localSha: SHA, remoteRef: 'refs/tags/v1' },
      { localSha: OLD, remoteRef: 'refs/heads/other' },
    ]);
  });

  test('a local ref typed with spaces is read whole', () => {
    expect(parsePushLines(`HEAD^{/fix bug} ${SHA} refs/heads/x ${ZERO}\n`)).toEqual([
      { localSha: SHA, remoteRef: 'refs/heads/x' },
    ]);
  });

  test('a ref name with Unicode whitespace, which git allows, is read whole', () => {
    for (const space of ['\u00a0', '\u2003', '\u2028', '\u3000', '\ufeff']) {
      const remoteRef = `refs/heads/docs${space}changes`;
      expect(parsePushLines(`${remoteRef} ${SHA} ${remoteRef} ${ZERO}\n`)).toEqual([{ localSha: SHA, remoteRef }]);
    }
  });

  test('empty input means nothing to push', () => {
    expect(parsePushLines('')).toEqual([]);
  });

  test('a line it cannot read is an error, not a pass', () => {
    expect(() => parsePushLines('refs/heads/x abc refs/heads/x def\n')).toThrow("can't read");
  });
});

describe('judgePush', () => {
  const branch = { localSha: SHA, remoteRef: 'refs/heads/fix' };
  const wip = { localSha: SHA, remoteRef: 'refs/heads/wip/fix' };
  const facts = (changedPaths: string[], hasRecord: boolean) => (): PushFacts => ({ changedPaths, hasRecord });
  const broken = (): PushFacts => {
    throw new Error('no merge base');
  };

  test('a deletion, a tag or another non-branch ref is ignored without asking git', () => {
    for (const ref of [
      { localSha: ZERO, remoteRef: 'refs/heads/fix' },
      { localSha: SHA, remoteRef: 'refs/tags/v1' },
      { localSha: SHA, remoteRef: 'refs/notes/commits' },
    ]) {
      const lookUp = jest.fn(broken);
      expect(judgePush(ref, lookUp).action).toBe('ignore');
      expect(lookUp).not.toHaveBeenCalled();
    }
  });

  test('a branch with no covered change is allowed without a record', () => {
    expect(judgePush(branch, facts(['README.md', 'src/domain/x.ts'], false)).action).toBe('allow');
    expect(judgePush(branch, facts([], false)).action).toBe('allow');
  });

  test('a covered change with a record is allowed', () => {
    expect(judgePush(branch, facts(['src/screens/x.tsx'], true)).action).toBe('allow');
  });

  test('a covered change with no record is blocked, and names the file and the command', () => {
    const verdict = judgePush(branch, facts(['README.md', 'src/screens/x.tsx', 'app.json'], false));
    expect(verdict.action).toBe('block');
    expect(verdict.reason).toContain('src/screens/x.tsx and 1 more');
    expect(verdict.reason).toContain('npm run test:ios:record');
  });

  test('a push that git cannot compare with origin/main is blocked, and suggests a fetch', () => {
    const verdict = judgePush(branch, broken);
    expect(verdict.action).toBe('block');
    expect(verdict.reason).toContain('no merge base');
    expect(verdict.reason).toContain('git fetch origin main');
  });

  test('main is judged like any other branch', () => {
    expect(judgePush({ ...branch, remoteRef: 'refs/heads/main' }, facts(['app.json'], false)).action).toBe('block');
  });

  test('a wip/ branch is only warned, in both cases that would block', () => {
    expect(judgePush(wip, facts(['app.json'], false)).action).toBe('warn');
    expect(judgePush(wip, broken).action).toBe('warn');
  });

  test('only a remote name under wip/ counts as wip', () => {
    for (const remoteRef of ['refs/heads/wip', 'refs/heads/wip-fix', 'refs/heads/fix/wip/x']) {
      expect(judgePush({ ...branch, remoteRef }, broken).action).toBe('block');
    }
  });

  test('the pushed commit is the one looked up', () => {
    const lookUp = jest.fn(facts([], false));
    judgePush({ ...branch, localSha: OLD }, lookUp);
    expect(lookUp).toHaveBeenCalledWith(OLD);
  });
});
