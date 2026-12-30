import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  ALWAYS_FULL_PATHS,
  COVERED_PATHS,
  describeSimulator,
  formatPlan,
  formatSummary,
  gitHubArgs,
  isCovered,
  judgePush,
  judgeRun,
  metroProblem,
  NIGHTLY_JOBS,
  parsePushLines,
  placesToRun,
  readInventory,
  readPass,
  recordPath,
  replaces,
  requireNightly,
  type Pass,
  type PushFacts,
  type Coverage,
  type RunRecord,
  type Selection,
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

const spec = (...tests: object[]) => ({
  title: 't',
  ok: true,
  tags: [],
  tests,
  id: 'x',
  file: 'a.spec.ts',
  line: 5,
  column: 3,
});
/** The tests that `report()` below holds. */
const REPORTED = ['t', 'group › t', 'group › inner › t'].flatMap((title, index) =>
  Array.from({ length: index === 0 ? 34 : 1 }, () => ({ place: 'tests/a.spec.ts:5', title })),
);

/** A report of 35 passing tests plus `last`, which sits two describe blocks deep. */
function report({ last = passed as object, stats = {}, errors = [] as unknown } = {}): string {
  const inner = { title: 'inner', file: 'a.spec.ts', line: 3, column: 8, specs: [spec(last)] };
  const group = { title: 'group', file: 'a.spec.ts', line: 2, column: 6, specs: [spec(passed)], suites: [inner] };
  const file = { title: 'a.spec.ts', file: 'a.spec.ts', column: 0, line: 0, specs: Array(34).fill(spec(passed)) };
  return JSON.stringify({ config: {}, suites: [{ ...file, suites: [group] }], errors, stats: { ...PASS, ...stats } });
}

/** Judges a run that should have had the tests of `report()`. */
const judge = (exitCode: number | null, text: string | null) => judgeRun(exitCode, text, REPORTED);

describe('judgeRun', () => {
  test('a run where every test passed is a pass', () => {
    expect(judge(0, report())).toEqual({ counts: PASS, notPassed: 0, problems: [] });
  });

  test('a failed, flaky or skipped test is refused and disproves an earlier pass, even when the suite exits 0', () => {
    const failed = report({ last: reported('unexpected', 'failed'), stats: { expected: 35, unexpected: 1 } });
    expect(judge(0, failed)).toMatchObject({ notPassed: 1, problems: ['1 failed'] });
    const flaky = report({ last: reported('flaky', 'failed', 'passed'), stats: { expected: 35, flaky: 1 } });
    expect(judge(0, flaky)).toMatchObject({ notPassed: 1, problems: ['1 flaky'] });
    const skipped = report({ last: reported('skipped', 'skipped'), stats: { expected: 35, skipped: 1 } });
    expect(judge(0, skipped)).toMatchObject({ notPassed: 1, problems: ['1 skipped'] });
  });

  test('a test.fail() test that fails is refused and disproves an earlier pass, though the totals call it expected', () => {
    expect(judge(0, report({ last: failedAsExpected }))).toEqual({
      counts: PASS,
      notPassed: 1,
      problems: ['1 failed as expected, which is not a pass'],
    });
  });

  test('an expected test passed only if it was attempted and every attempt passed', () => {
    for (const attempts of [[], ['timedOut'], ['interrupted'], ['failed', 'passed']]) {
      expect(judge(0, report({ last: reported('expected', ...attempts) }))).toMatchObject({
        notPassed: 1,
        problems: ['1 failed as expected, which is not a pass'],
      });
    }
  });

  test('tests that do not add up to the totals are refused', () => {
    const problems = ["the report's tests don't add up to its totals"];
    for (const expected of [35, 37]) {
      expect(judge(0, report({ stats: { expected } }))).toMatchObject({ notPassed: 0, problems });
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
      expect(judge(0, report({ last }))).toMatchObject({ notPassed: 1, problems });
    }
  });

  test('totals that show a test did not pass disprove an earlier pass, whatever the tests say', () => {
    for (const outcome of ['unexpected', 'flaky', 'skipped']) {
      expect(judge(0, report({ stats: { expected: 34, [outcome]: 2 } })).notPassed).toBe(2);
      expect(judge(0, report({ last: failedAsExpected, stats: { [outcome]: 2 } })).notPassed).toBe(2);
    }
  });

  test('a run with zero tests is refused', () => {
    const empty = JSON.stringify({ suites: [], errors: [], stats: { ...PASS, expected: 0 } });
    expect(judgeRun(0, empty, [])).toMatchObject({ notPassed: 0, problems: ['no test passed'] });
  });

  test('an error outside the tests, such as a forbidden test.only, is refused', () => {
    const problems = ['1 error(s) outside the tests'];
    expect(judge(0, report({ errors: [{ message: 'boom' }] }))).toMatchObject({ notPassed: 0, problems });
  });

  test('a non-zero exit or a signal is refused, even when every test passed', () => {
    expect(judge(1, report())).toMatchObject({ notPassed: 0, problems: ['the suite exited with 1'] });
    expect(judge(null, report())).toMatchObject({ notPassed: 0, problems: ['the suite exited with a signal'] });
  });

  test('a report that can only be read in part still disproves an earlier pass if that part shows a failure', () => {
    const last = reported('unexpected', 'failed');
    for (const text of [
      report({ last, stats: { skipped: undefined } }),
      report({ last, errors: null }),
      JSON.stringify({ suites: null, errors: [], stats: { ...PASS, unexpected: 1 } }),
    ]) {
      const problems = ['the JSON report is missing or broken'];
      expect(judge(0, text)).toEqual({ counts: null, notPassed: 1, problems });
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
      expect(judge(0, text)).toEqual({
        counts: null,
        notPassed: 0,
        problems: ['the JSON report is missing or broken'],
      });
    }
  });
});

describe('judgeRun compares the tests with the expected ones', () => {
  type Ran = [file: string, line: number, title: string];
  /** A report of one passing test for each of these. */
  const ran = (...tests: Ran[]) => {
    const specs = tests.map(([file, line, title]) => ({ ...spec(passed), file, line, title }));
    const suites = [{ title: 'a.spec.ts', specs }];
    return JSON.stringify({ suites, errors: [], stats: { ...PASS, expected: tests.length } });
  };
  const LOOP: Ran[] = [1, 2, 3, 4].map((n) => ['a.spec.ts', 13, `sample ${n}`]);
  const OTHER: Ran = ['sessions/b.spec.ts', 7, 'other'];
  const expected = [...LOOP, OTHER].map(([file, line, title]) => ({ place: `tests/${file}:${line}`, title }));

  test('a report with exactly the expected tests is a pass, in any order', () => {
    expect(judgeRun(0, ran(OTHER, ...LOOP), expected).problems).toEqual([]);
  });

  test('a loop that made only some of its tests is refused, though its line did run', () => {
    expect(judgeRun(0, ran(LOOP[0], LOOP[1], LOOP[2], OTHER), expected).problems).toEqual([
      'selected but not run: tests/a.spec.ts:13 sample 4',
    ]);
  });

  test('a test that was not expected is refused, on a line of its own or on one that was', () => {
    for (const extra of [['a.spec.ts', 30, 'new'], ['a.spec.ts', 13, 'sample 5'], LOOP[0]] as Ran[]) {
      expect(judgeRun(0, ran(...LOOP, OTHER, extra), expected).problems).toEqual([
        `run but not selected: tests/${extra[0]}:${extra[1]} ${extra[2]}`,
      ]);
    }
  });

  test('a full run that lost a test is refused', () => {
    const full = [...REPORTED, { place: 'tests/z.spec.ts:1', title: 'lost' }];
    expect(judgeRun(0, report(), full).problems).toEqual(['selected but not run: tests/z.spec.ts:1 lost']);
  });
});

describe('readInventory', () => {
  // Listing gives the same report, with no attempts and every test "skipped".
  const listed = { ...reported('skipped'), results: [] };
  const suites = [
    { title: 'a.spec.ts', specs: [], suites: [{ title: 'group', specs: [{ ...spec(listed), tags: ['smoke'] }] }] },
  ];

  test('gives each test its place, column, full title and tags', () => {
    expect(readInventory(JSON.stringify({ suites, errors: [] }))).toEqual([
      { place: 'tests/a.spec.ts:5', column: 3, title: 'group › t', tags: ['@smoke'] },
    ]);
  });

  test('throws when a spec failed to load, no test is listed, or the reply has another shape', () => {
    const [{ suites: groups }] = suites;
    for (const reply of [
      { suites, errors: [{ message: 'boom' }] },
      { suites, errors: undefined },
      { suites: [], errors: [] },
      { suites: [{ title: 'a', specs: [{ ...spec(listed), line: undefined }] }], errors: [] },
      { suites: [{ title: 'a', specs: [{ ...spec(listed), tags: undefined }] }], errors: [] },
      { suites: [{ title: 'a', suites: groups }], errors: [] },
    ]) {
      expect(() => readInventory(JSON.stringify(reply))).toThrow();
    }
    expect(() => readInventory('')).toThrow();
  });
});

describe('requireNightly', () => {
  const now = new Date('2027-01-05T12:00:00Z');
  const inventory = ['a', 'b'].map((title) => ({ place: 'tests/a.spec.ts:3', title }));
  const short: Selection = { kind: 'short', tests: [{ ...inventory[0], reason: '@smoke' }] };
  const nightly = (hoursAgo: number, other: object = {}) => ({
    id: hoursAgo,
    run_attempt: 1,
    event: 'schedule',
    head_branch: 'main',
    conclusion: 'success',
    created_at: new Date(now.getTime() - hoursAgo * 3_600_000).toISOString(),
    ...other,
  });
  const job = (name: string, conclusion: string | null = 'success', status = 'completed') => ({
    name,
    conclusion,
    status,
  });
  const BOTH = [job('android'), job('ios')];
  /** Stands in for GitHub: these runs, and these jobs for each `id/attempt`. */
  const gitHub = (runs: object[], jobs: Record<string, object[]> = {}) =>
    jest.fn((path: string) => {
      const attempt = /^actions\/runs\/(\d+)\/attempts\/(\d+)\/jobs\?/.exec(path);
      const found = attempt ? (jobs[`${attempt[1]}/${attempt[2]}`] ?? BOTH) : [];
      return JSON.stringify(attempt ? { total_count: found.length, jobs: found } : { workflow_runs: runs });
    });
  const NONE = 'no nightly passed on both platforms in the last 72 hours';
  const UNREADABLE = "GitHub's nightlies couldn't be read";
  const full = (reason: string) => ({ kind: 'full', reason, tests: inventory });

  test('a nightly that passed on both platforms 71 hours ago keeps the run short, and the newest one is named', () => {
    const { created_at } = nightly(71);
    const runs = [nightly(71)];
    expect(requireNightly(short, inventory, gitHub(runs), now)).toEqual({ ...short, nightly: { id: 71, created_at } });
    const several = gitHub([nightly(90), nightly(5), nightly(30)]);
    expect(requireNightly(short, inventory, several, now)).toMatchObject({ nightly: { id: 5 } });
  });

  test('one that passed 73 hours ago means the full suite, with every test listed', () => {
    expect(requireNightly(short, inventory, gitHub([nightly(73)]), now)).toEqual(full(NONE));
  });

  test('none that passed, or only runs that do not count, means the full suite', () => {
    const others = [
      nightly(5, { conclusion: 'failure' }),
      nightly(5, { event: 'workflow_dispatch' }),
      nightly(5, { head_branch: 'fix' }),
      nightly(5, { created_at: 'yesterday' }),
      nightly(-5),
    ];
    for (const runs of [[], ...others.map((run) => [run])]) {
      expect(requireNightly(short, inventory, gitHub(runs), now)).toEqual(full(NONE));
    }
  });

  test('a green run without a green job for both platforms does not count', () => {
    for (const jobs of [
      [job('android')],
      [job('ios')],
      [],
      [job('android'), job('ios', 'skipped')],
      [job('android'), job('ios', 'cancelled')],
      [job('android', 'failure'), job('ios')],
      [job('android'), job('ios', null, 'in_progress')],
      [job('android'), job('ios', 'success', 'queued')],
      [...BOTH, job('ios', 'cancelled')],
    ]) {
      expect(requireNightly(short, inventory, gitHub([nightly(5)], { '5/1': jobs }), now)).toEqual(full(NONE));
    }
  });

  test('an older one that did pass on both still counts, if it is recent enough', () => {
    const jobs = { '5/1': [job('android'), job('ios', 'skipped')] };
    expect(requireNightly(short, inventory, gitHub([nightly(5), nightly(29)], jobs), now)).toMatchObject({
      nightly: { id: 29 },
    });
    expect(requireNightly(short, inventory, gitHub([nightly(5), nightly(80)], jobs), now)).toEqual(full(NONE));
  });

  test('after a rerun of one job, the latest attempt decides, and it must list both', () => {
    const rerun = [nightly(5, { run_attempt: 2 })];
    const first = { '5/1': [job('android'), job('ios', 'cancelled')] };
    expect(requireNightly(short, inventory, gitHub(rerun, { ...first, '5/2': BOTH }), now)).toMatchObject({
      nightly: { id: 5 },
    });
    for (const second of [[job('ios')], [job('android'), job('ios', 'cancelled')]]) {
      expect(requireNightly(short, inventory, gitHub(rerun, { '5/1': BOTH, '5/2': second }), now)).toEqual(full(NONE));
    }
  });

  test('a reply that cannot be read means the full suite, for the runs and for the jobs', () => {
    const fails = () => {
      throw new Error('no network');
    };
    const runs = JSON.stringify({ workflow_runs: [nightly(5)] });
    const jobsReply = (text: string) => (path: string) => (path.includes('/attempts/') ? text : runs);
    for (const read of [
      fails,
      ...['', '{', 'null', '{}', '{"workflow_runs":{}}', '{"workflow_runs":[null]}'].map((text) => () => text),
      gitHub([nightly(5, { run_attempt: undefined })]),
      (path: string) => (path.includes('/attempts/') ? fails() : runs),
      ...['', '{}', '{"total_count":1,"jobs":[null]}'].map(jobsReply),
      // More jobs than this page shows.
      jobsReply(JSON.stringify({ total_count: 3, jobs: BOTH })),
    ]) {
      expect(requireNightly(short, inventory, read, now)).toEqual(full(UNREADABLE));
    }
  });

  test('a full selection stays full, for its own reason, and asks GitHub nothing', () => {
    const read = gitHub([nightly(5)]);
    const selection: Selection = { kind: 'full', reason: 'app.json changed', tests: inventory };
    expect(requireNightly(selection, inventory, read, now)).toEqual(selection);
    expect(read).not.toHaveBeenCalled();
  });

  test('GitHub is asked about the repo of the origin remote, by name', () => {
    const args = ['api', '--hostname', 'github.com', 'repos/me/my.app/actions/runs'];
    for (const remote of [
      'https://github.com/me/my.app.git',
      'https://github.com/me/my.app',
      'https://user@github.com/me/my.app.git',
      'git@github.com:me/my.app.git',
      'ssh://git@github.com/me/my.app.git',
    ]) {
      expect(gitHubArgs(remote, 'actions/runs')).toEqual(args);
    }
    for (const remote of [
      '',
      '/work/app.git',
      'https://example.com/me/app.git',
      'https://github.com.example.com/me/app',
    ]) {
      expect(() => gitHubArgs(remote, 'actions/runs')).toThrow('not a repo on GitHub');
    }
  });

  test('the command lets no environment variable choose the repo for gh or git', () => {
    const command = readFileSync(join(__dirname, 'ios-run.ts'), 'utf8');
    // gh fills in {owner}/{repo} from GH_REPO, if that is set.
    expect(command).not.toContain('{owner}');
    expect(command.match(/'gh'/g)).toHaveLength(1);
    expect(command).toContain("read('gh', ...gitHubArgs(git('remote', 'get-url', 'origin'), path))");
    // Before the first other use of git.
    const cleared = command.indexOf("for (const name of git('rev-parse', '--local-env-vars')");
    expect(cleared).toBeGreaterThan(0);
    expect(cleared).toBeLessThan(command.indexOf('const options = '));
  });

  test('the jobs it looks for are all the jobs of the UI workflow', () => {
    const workflow = readFileSync(join(__dirname, '../.github/workflows/ui-tests.yml'), 'utf8');
    const jobs = [...workflow.split('\njobs:\n')[1].matchAll(/^ {2}([\w-]+):$/gm)].map((match) => match[1]);
    expect(jobs).toEqual(NIGHTLY_JOBS);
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

test('the hook imports nothing from node_modules, so it works in a clone without them', () => {
  const read = (name: string) => readFileSync(join(__dirname, name), 'utf8');
  const imports = (name: string) => [...read(name).matchAll(/ from '([^']+)'/g)].map((match) => match[1]);
  expect(imports('ios-pre-push.ts')).toEqual(['node:child_process', 'node:fs', './ios-run-lib.ts']);
  expect(imports('ios-run-lib.ts')).toEqual(['node:path']);
});

describe('the record', () => {
  const TREE = '1'.repeat(40);
  const PATHS = ['app.json', 'test/mobilewright/tests/a.spec.ts', 'test/mobilewright/tests/deep/b.spec.ts'];
  const tests = [
    { place: 'tests/a.spec.ts:3', title: 'group › opens' },
    { place: 'tests/a.spec.ts:9', title: '`side ${n}` 1' },
    { place: 'tests/a.spec.ts:9', title: '`side ${n}` 2' },
    { place: 'tests/deep/b.spec.ts:7', title: 'closes' },
  ];
  const run = {
    main: '2'.repeat(40),
    commit: '3'.repeat(40),
    tree: TREE,
    startedAt: '2027-01-05T09:40:00.000Z',
    finishedAt: '2027-01-05T10:00:00.000Z',
    simulator: { model: 'iPhone 17 Pro', ios: '26.5' },
  };
  const fullRun: Coverage = { kind: 'full', reason: 'app.json changed', tests };
  const shortRun: Coverage = {
    kind: 'short',
    nightly: { id: 42, created_at: '2027-01-05T04:00:00Z' },
    tests: tests.slice(0, 3).map((test, index) => ({ ...test, reason: index === 0 ? '@smoke' : 'uses close' })),
  };
  const full: RunRecord = { ...run, ...fullRun, counts: { ...PASS, expected: 4 } };
  const short: RunRecord = { ...run, ...shortRun, counts: { ...PASS, expected: 3 } };
  const readBack = (record: object, tree = TREE) => readPass(JSON.stringify(record), tree, PATHS);

  test('is named after the tree, inside the git directory', () => {
    expect(recordPath('/repo/.git', 'abc123')).toBe('/repo/.git/ios-ui-passes/abc123.json');
  });

  test('the summary of a full run gives its reason and every test, and says what is not confirmed', () => {
    expect(formatSummary(full).split('\n')).toEqual([
      'Local iOS run, FULL: the entire UI suite passed (`npm run test:ios:record`).',
      '',
      `- Commit: ${run.commit}`,
      `- Tree: ${TREE}`,
      `- Compared with main: ${run.main}`,
      '- Why the entire suite: app.json changed',
      '- Selected: 4',
      '  - `tests/a.spec.ts:3` group › opens',
      '  - `tests/a.spec.ts:9` side ${n} 1',
      '  - `tests/a.spec.ts:9` side ${n} 2',
      '  - `tests/deep/b.spec.ts:7` closes',
      '- Finished: 2027-01-05T10:00:00.000Z',
      '- Tests: 4 passed, 0 failed, 0 flaky, 0 skipped',
      '- Simulator: iPhone 17 Pro, iOS 26.5',
      '- Not confirmed by the command: that `node_modules` and the installed dev build match this commit.',
    ]);
  });

  test('the summary of a short run names the nightly it relied on, and each test with its reason', () => {
    const lines = formatSummary(short).split('\n');
    expect(lines[0]).toMatch(/^Local iOS run, SHORT: the `@smoke` tests and/);
    expect(lines.slice(5, 9)).toEqual([
      '- Last nightly that passed on both platforms: 42, created 2027-01-05T04:00:00Z',
      '- Selected: 3',
      '  - `tests/a.spec.ts:3` group › opens (@smoke)',
      '  - `tests/a.spec.ts:9` side ${n} 1 (uses close)',
    ]);
  });

  test('--list shows the same tests, and the Android command gives each place once', () => {
    const plan = formatPlan(shortRun, 'c0ffee', 'beef00');
    expect(plan).toMatch(/^Local iOS run, SHORT: /);
    expect(plan).toContain('  - `tests/a.spec.ts:3` group › opens (@smoke)');
    expect(plan).toMatch(/\nnpm run test:android -- tests\/a\.spec\.ts:3 tests\/a\.spec\.ts:9$/);
    const fullPlan = formatPlan(fullRun, 'c0ffee', 'beef00');
    expect(fullPlan).toContain('- Selected: 4\n  - `tests/a.spec.ts:3` group › opens\n');
    expect(fullPlan).toMatch(/\nnpm run test:android$/);
    expect(placesToRun(fullRun)).toEqual([]);
  });

  test('a short pass never replaces a full one, and anything else does', () => {
    const [a, b] = (['full', 'short'] as const).map((kind): Pass => ({ kind, main: 'beef00' }));
    expect(replaces('short', a)).toBe(false);
    for (const [kind, earlier] of [
      ['short', b],
      ['short', null],
      ['full', b],
      ['full', a],
    ] as const) {
      expect(replaces(kind, earlier)).toBe(true);
    }
  });

  test('a complete record is read back with its kind and main commit', () => {
    expect(readBack(full)).toEqual({ kind: 'full', main: run.main });
    expect(readBack(short)).toEqual({ kind: 'short', main: run.main });
  });

  test('a record of other files counts as missing', () => {
    expect(readBack(full, '4'.repeat(40))).toBeNull();
    expect(readBack(short, '4'.repeat(40))).toBeNull();
  });

  test('a pass of no tests counts as missing, even if the files have no specs', () => {
    const none = { ...full, tests: [], counts: { ...full.counts, expected: 0 } };
    expect(readPass(JSON.stringify(none), TREE, ['app.json'])).toBeNull();
  });

  test('text that is not a record counts as missing', () => {
    for (const text of ['', '{', 'null', '[]', '{}', '{"kind":"full","main":""}']) {
      expect(readPass(text, TREE, PATHS)).toBeNull();
    }
  });

  test('a record without one of its parts counts as missing, also one from before there were kinds', () => {
    for (const record of [full, short]) {
      for (const part of Object.keys(record)) {
        const { [part]: _, ...rest } = record as unknown as Record<string, unknown>;
        expect([part, readBack(rest)]).toEqual([part, null]);
      }
    }
  });

  test.each<[string, object]>([
    ['a failed test', { counts: { ...full.counts, unexpected: 1 } }],
    ['a flaky test', { counts: { ...full.counts, flaky: 1 } }],
    ['a skipped test', { counts: { ...full.counts, skipped: 1 } }],
    ['more passes than tests', { counts: { ...full.counts, expected: 36 } }],
    ['the same test twice', { tests: [...tests, tests[0]], counts: { ...full.counts, expected: 5 } }],
    ['a test without a title', { tests: [...tests.slice(1), { place: 'tests/a.spec.ts:3', title: '' }] }],
    ['a test without a line', { tests: [...tests.slice(1), { place: 'tests/a.spec.ts', title: 'x' }] }],
    ['a spec that the files do not have', { tests: [...tests.slice(1), { place: 'tests/c.spec.ts:3', title: 'x' }] }],
    ['a full run without one of the specs', { tests: tests.slice(0, 3), counts: { ...full.counts, expected: 3 } }],
    ['a full run that names a nightly', { nightly: shortRun.nightly }],
    ['an empty reason', { reason: '' }],
    ['a commit that is not a hash', { commit: 'HEAD' }],
    ['a main commit that is not a hash', { main: 'main' }],
    ['an end before its start', { finishedAt: '2027-01-05T09:00:00.000Z' }],
    ['a time that is not one', { startedAt: 'today' }],
    ['another kind', { kind: 'FULL' }],
  ])('a full record with %s counts as missing', (_, change) => {
    expect(readBack({ ...full, ...change })).toBeNull();
  });

  test.each<[string, object]>([
    ['the reason of a full run', { reason: 'app.json changed' }],
    ['a test without a reason', { tests: [shortRun.tests[0], ...tests.slice(1, 3)] }],
    ['no smoke test', { tests: tests.slice(0, 3).map((test) => ({ ...test, reason: 'uses close' })) }],
    ['a nightly without an ID', { nightly: { created_at: '2027-01-05T04:00:00Z' } }],
    ['a nightly that was too old', { nightly: { id: 42, created_at: '2027-01-02T09:00:00Z' } }],
    ['a nightly from after it', { nightly: { id: 42, created_at: '2027-01-05T09:50:00Z' } }],
  ])('a short record with %s counts as missing', (_, change) => {
    expect(readBack({ ...short, ...change })).toBeNull();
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
  const full: Pass = { kind: 'full', main: 'old main' };
  const short: Pass = { kind: 'short', main: 'main' };
  const facts = (changedPaths: string[], pass: Pass | null) => (): PushFacts => ({ changedPaths, main: 'main', pass });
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
    expect(judgePush(branch, facts(['README.md', 'src/domain/x.ts'], null)).action).toBe('allow');
    expect(judgePush(branch, facts([], null)).action).toBe('allow');
  });

  test('a full record allows any change', () => {
    for (const path of ['src/screens/x.tsx', 'app.json', 'package-lock.json']) {
      expect(judgePush(branch, facts([path], full)).action).toBe('allow');
    }
  });

  test('a short record allows a change it can cover, compared with the same main commit', () => {
    const changed = ['test/mobilewright/src/pageobjects/roll.screen.ts', 'README.md'];
    expect(judgePush(branch, facts(changed, short)).action).toBe('allow');
  });

  test('a short record blocks a change that always needs the full suite, and asks for it', () => {
    for (const path of ['app.json', 'package-lock.json', 'test/mobilewright/src/fixtures/base.ts']) {
      const verdict = judgePush(branch, facts(['src/screens/x.tsx', path], short));
      expect(verdict.action).toBe('block');
      expect(verdict.reason).toContain(`${path}, which needs a full iOS run`);
      expect(verdict.reason).toContain('npm run test:ios:record -- --full');
    }
  });

  test('a short record that was compared with another main commit blocks', () => {
    const verdict = judgePush(branch, facts(['src/screens/x.tsx'], { kind: 'short', main: 'old main' }));
    expect(verdict.action).toBe('block');
    expect(verdict.reason).toContain('another commit on main');
  });

  test('a covered change with no record is blocked, and names the file and the command', () => {
    const verdict = judgePush(branch, facts(['README.md', 'src/screens/x.tsx', 'app.json'], null));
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
    expect(judgePush({ ...branch, remoteRef: 'refs/heads/main' }, facts(['app.json'], null)).action).toBe('block');
  });

  test('a wip/ branch is only warned, in every case that would block', () => {
    expect(judgePush(wip, facts(['app.json'], null)).action).toBe('warn');
    expect(judgePush(wip, facts(['app.json'], short)).action).toBe('warn');
    expect(judgePush(wip, facts(['src/screens/x.tsx'], { ...short, main: 'old main' })).action).toBe('warn');
    expect(judgePush(wip, broken).action).toBe('warn');
  });

  test('only a remote name under wip/ counts as wip', () => {
    for (const remoteRef of ['refs/heads/wip', 'refs/heads/wip-fix', 'refs/heads/fix/wip/x']) {
      expect(judgePush({ ...branch, remoteRef }, broken).action).toBe('block');
    }
  });

  test('the pushed commit is the one looked up', () => {
    const lookUp = jest.fn(facts([], null));
    judgePush({ ...branch, localSha: OLD }, lookUp);
    expect(lookUp).toHaveBeenCalledWith(OLD);
  });
});
