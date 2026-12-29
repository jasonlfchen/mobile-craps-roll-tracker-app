import {
  findIosJob,
  MAX_RETRIES,
  reasonsNotToRetry,
  warningFor,
  type Annotation,
  type Job,
  type Run,
  type RunList,
} from './ios-retry-lib';

interface Fixture {
  run: Run;
  jobs: Job[];
  annotations: Annotation[];
  /** Left out, the run is the newest nightly, so that rule can't hide the one under test. */
  nightlies?: RunList;
}

// Cut from GitHub's replies for real runs: only the fields the decision uses, and only the number of steps.
const NIGHTLY: Run = {
  path: '.github/workflows/ui-tests.yml',
  event: 'schedule',
  head_branch: 'main',
  status: 'completed',
  conclusion: 'failure',
  run_attempt: 1,
  run_number: 39,
};
const PUSH: Run = { ...NIGHTLY, event: 'push' };
const steps = (count: number) => Array.from({ length: count }, () => ({}));
const NO_RUNNER = 'The job was not acquired by Runner of type hosted even after multiple attempts';
const QUEUE_NOTICE: Annotation = {
  annotation_level: 'notice',
  message: 'Due to capacity constraints, jobs targeting macOS arm64 runners may experience longer queue times.',
};
const failure = (message: string): Annotation => ({ annotation_level: 'failure', message });

const RUN_52523049113: Fixture = {
  run: NIGHTLY,
  jobs: [
    { id: 162497073671, run_attempt: 1, name: 'android', conclusion: 'success', steps: steps(16) },
    { id: 162514744757, run_attempt: 1, name: 'ios', conclusion: 'cancelled', steps: steps(0) },
  ],
  annotations: [failure(NO_RUNNER), QUEUE_NOTICE],
};
const RUN_51968111432: Fixture = {
  run: { ...NIGHTLY, run_number: 24 },
  jobs: [
    { id: 160676511781, run_attempt: 1, name: 'android', conclusion: 'failure', steps: steps(16) },
    { id: 160690306127, run_attempt: 1, name: 'ios', conclusion: 'cancelled', steps: steps(0) },
  ],
  annotations: [failure(NO_RUNNER), QUEUE_NOTICE],
};
const RUN_52485967449_ATTEMPT_1: Fixture = {
  run: { ...NIGHTLY, event: 'workflow_dispatch', head_branch: 'fix/ios-agent-first-start', run_number: 36 },
  jobs: [
    { id: 162371921674, run_attempt: 1, name: 'android', conclusion: 'success', steps: steps(16) },
    { id: 162390095543, run_attempt: 1, name: 'ios', conclusion: 'cancelled', steps: steps(0) },
  ],
  annotations: [failure(NO_RUNNER), QUEUE_NOTICE],
};
const RUN_51886739035: Fixture = {
  run: { ...PUSH, run_number: 17 },
  jobs: [
    { id: 160418565394, run_attempt: 1, name: 'android', conclusion: 'success', steps: steps(16) },
    { id: 160431160272, run_attempt: 1, name: 'ios', conclusion: 'failure', steps: steps(13) },
  ],
  annotations: [failure('Process completed with exit code 1.'), QUEUE_NOTICE],
};
const RUN_52025709852: Fixture = {
  run: { ...PUSH, conclusion: 'cancelled', run_number: 26 },
  jobs: [
    { id: 160860082922, run_attempt: 1, name: 'android', conclusion: 'cancelled', steps: steps(16) },
    { id: 160868847689, run_attempt: 1, name: 'ios', conclusion: 'cancelled', steps: steps(0) },
  ],
  annotations: [],
};
const RUN_52072720672: Fixture = {
  run: { ...PUSH, conclusion: 'cancelled', run_number: 28 },
  jobs: [
    { id: 161010996220, run_attempt: 1, name: 'android', conclusion: 'success', steps: steps(16) },
    { id: 161020776881, run_attempt: 1, name: 'ios', conclusion: 'cancelled', steps: steps(13) },
  ],
  annotations: [
    failure('Canceling since a higher priority waiting request for ui-tests-refs/heads/main exists'),
    failure('The operation was canceled.'),
    QUEUE_NOTICE,
  ],
};
const RUN_51778359241: Fixture = {
  run: { ...PUSH, conclusion: 'cancelled', run_number: 12 },
  jobs: [
    { id: 160071966119, run_attempt: 1, name: 'android', conclusion: 'success', steps: steps(16) },
    { id: 160083736094, run_attempt: 1, name: 'ios', conclusion: 'cancelled', steps: steps(10) },
  ],
  annotations: [
    failure('The job has exceeded the maximum execution time of 1h0m0s'),
    failure('The operation was canceled.'),
    QUEUE_NOTICE,
  ],
};

const listOf = (...runs: Run[]): RunList => ({ total_count: runs.length, workflow_runs: runs });
const reasonsFor = ({ run, jobs, annotations, nightlies = listOf(run) }: Fixture) =>
  reasonsNotToRetry(run, jobs, annotations, nightlies);
const rulesFor = (fixture: Fixture) => reasonsFor(fixture).map(({ rule }) => rule);
const withRun = (fixture: Fixture, change: Partial<Run>): Fixture => ({
  ...fixture,
  run: { ...fixture.run, ...change },
});
/** The same drop at another attempt: GitHub gives the run and its jobs the same number. */
const atAttempt = (fixture: Fixture, attempt: number | undefined): Fixture => ({
  ...withRun(fixture, { run_attempt: attempt }),
  jobs: fixture.jobs.map((job) => ({ ...job, run_attempt: attempt })),
});

const DROPPED = RUN_52523049113;
const [ANDROID, IOS] = DROPPED.jobs;
const withIos = (change: Partial<Job>): Fixture => ({ ...DROPPED, jobs: [ANDROID, { ...IOS, ...change }] });

describe('a nightly whose iOS job got no runner', () => {
  test('is retried (run 52523049113)', () => {
    expect(reasonsFor(RUN_52523049113)).toEqual([]);
    expect(findIosJob(RUN_52523049113.jobs)?.id).toBe(162514744757);
  });

  test('is retried when Android failed too, and only the iOS job is picked (run 51968111432)', () => {
    expect(reasonsFor(RUN_51968111432)).toEqual([]);
    expect(findIosJob(RUN_51968111432.jobs)?.id).toBe(160690306127);
  });

  test('is retried twice, so attempt 3 is the last (run 52523049113)', () => {
    expect(MAX_RETRIES).toBe(2);
    expect(rulesFor(atAttempt(DROPPED, 2))).toEqual([]);
    expect(rulesFor(atAttempt(DROPPED, 3))).toEqual(['attempt']);
  });
});

describe('real runs that must not be retried', () => {
  test('a manual run on a branch, even when iOS got no runner (run 52485967449, attempt 1)', () => {
    expect(rulesFor(RUN_52485967449_ATTEMPT_1)).toEqual(['nightly']);
    expect(reasonsFor(RUN_52485967449_ATTEMPT_1)[0].text).toContain('event workflow_dispatch');
  });

  test.each([
    ['a failed test (run 51886739035)', RUN_51886739035, ['dropped', 'annotation']],
    ['replaced before iOS started (run 52025709852)', RUN_52025709852, ['failed', 'annotation']],
    ['replaced while iOS ran (run 52072720672)', RUN_52072720672, ['failed', 'dropped', 'annotation']],
    ['a timeout (run 51778359241)', RUN_51778359241, ['failed', 'dropped', 'annotation']],
  ])('%s, had it been a nightly', (_, fixture, rules) => {
    expect(rulesFor(withRun(fixture, { event: 'schedule' }))).toEqual(rules);
  });
});

// Each case changes one thing in run 52523049113, so only the rule it names can stop the retry.
describe('one signal that is wrong or missing is enough for no retry', () => {
  test.each<[string, Fixture, string]>([
    ['another workflow', withRun(DROPPED, { path: '.github/workflows/checks.yml' }), 'nightly'],
    ['another event', withRun(DROPPED, { event: 'workflow_dispatch' }), 'nightly'],
    ['another branch', withRun(DROPPED, { head_branch: 'feature' }), 'nightly'],
    ['a run in progress', withRun(DROPPED, { status: 'in_progress' }), 'failed'],
    ['a cancelled run', withRun(DROPPED, { conclusion: 'cancelled' }), 'failed'],
    ['attempt 0', atAttempt(DROPPED, 0), 'attempt'],
    ['no ios job', { ...DROPPED, jobs: [ANDROID] }, 'dropped'],
    ['two ios jobs', { ...DROPPED, jobs: [ANDROID, IOS, IOS] }, 'dropped'],
    ['an iOS job that failed', withIos({ conclusion: 'failure' }), 'dropped'],
    ['an iOS job that ran a step', withIos({ steps: steps(1) }), 'dropped'],
    ['an iOS job from an earlier attempt', withRun(DROPPED, { run_attempt: 2 }), 'dropped'],
    ['no annotations', { ...DROPPED, annotations: [] }, 'annotation'],
    ['other annotations only', { ...DROPPED, annotations: [QUEUE_NOTICE, failure('Other')] }, 'annotation'],
    [
      'the no-runner text at another level',
      { ...DROPPED, annotations: [{ annotation_level: 'notice', message: NO_RUNNER }] },
      'annotation',
    ],
  ])('%s', (_, fixture, rule) => {
    expect(rulesFor(fixture)).toEqual([rule]);
  });

  test('any field missing from the reply', () => {
    for (const field of ['path', 'event', 'head_branch', 'status', 'conclusion', 'run_number']) {
      expect(rulesFor(withRun(DROPPED, { [field]: undefined }))).toHaveLength(1);
    }
    expect(rulesFor(atAttempt(DROPPED, undefined))).toEqual(['attempt']);
    expect(rulesFor(withIos({ name: undefined }))).toEqual(['dropped']);
    expect(rulesFor(withIos({ conclusion: undefined }))).toEqual(['dropped']);
    expect(rulesFor(withIos({ steps: undefined }))).toEqual(['dropped']);
    expect(rulesFor(withIos({ run_attempt: undefined }))).toEqual(['dropped']);
    expect(rulesFor({ ...DROPPED, annotations: [{ message: NO_RUNNER }] })).toEqual(['annotation']);
    expect(rulesFor({ ...DROPPED, annotations: [{ annotation_level: 'failure' }] })).toEqual(['annotation']);
  });
});

// Runs 51968111432 (number 24) and 52523049113 (number 39). A rerun of the older one would cancel the newer.
describe('only the newest nightly is retried', () => {
  const OLDER = RUN_51968111432;

  test.each<[string, Partial<Run>]>([
    ['running', { status: 'in_progress', conclusion: null }],
    ['queued', { status: 'queued', conclusion: null }],
    ['completed', { status: 'completed', conclusion: 'success' }],
  ])('a newer nightly that is %s stops the retry, wherever it is in the list', (_, state) => {
    const newer = { ...DROPPED.run, ...state };
    for (const nightlies of [listOf(newer, OLDER.run), listOf(OLDER.run, newer)]) {
      expect(reasonsFor({ ...OLDER, nightlies })).toEqual([
        { rule: 'newest', text: 'run number 24 is not the newest nightly, 39 is' },
      ]);
    }
  });

  test('an older nightly does not stop the retry, wherever it is in the list', () => {
    expect(reasonsFor({ ...DROPPED, nightlies: listOf(OLDER.run, DROPPED.run) })).toEqual([]);
    expect(reasonsFor({ ...DROPPED, nightlies: listOf(DROPPED.run, OLDER.run) })).toEqual([]);
  });

  test.each<[string, RunList]>([
    ['is empty', listOf()],
    ['is missing', {}],
    ['has more runs than this page', { total_count: 101, workflow_runs: Array(100).fill(DROPPED.run) }],
    ['has no total', { workflow_runs: [DROPPED.run] }],
    ['has a run without a number', listOf(DROPPED.run, {})],
  ])('no retry when the list of nightlies %s', (_, nightlies) => {
    expect(reasonsFor({ ...DROPPED, nightlies })).toEqual([
      { rule: 'newest', text: 'it is unknown which nightly is the newest' },
    ]);
  });

  test('no retry when the list does not hold the run itself', () => {
    expect(rulesFor({ ...DROPPED, nightlies: listOf(OLDER.run) })).toEqual(['newest']);
  });
});

describe('warnings', () => {
  test('a drop whose annotation is missing warns that the wording may have changed', () => {
    expect(warningFor(reasonsFor({ ...DROPPED, annotations: [] }))).toContain('may have changed its wording');
  });

  test('a drop after the last retry warns that the retries are used up', () => {
    expect(warningFor(reasonsFor(atAttempt(DROPPED, 3)))).toContain('2 of 2 retries are used up');
  });

  test('a retry, any other single reason and several reasons give no warning', () => {
    expect(warningFor([])).toBeNull();
    expect(warningFor(reasonsFor(RUN_52485967449_ATTEMPT_1))).toBeNull();
    expect(warningFor(reasonsFor(withRun(atAttempt(DROPPED, 3), { event: 'push' })))).toBeNull();
    expect(warningFor(reasonsFor(RUN_51886739035))).toBeNull();
  });
});
