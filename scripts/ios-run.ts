// Runs the iOS UI tests that the checked-out commit needs, and records a pass:
//
//   npm run test:ios:record                (from test/mobilewright/)
//   npm run test:ios:record -- --list      print the tests, the reasons and the Android command; run nothing
//   npm run test:ios:record -- --full      run the entire suite
//
// It compares the commit with main and picks the @smoke tests and every test the change touches
// (scripts/ios-select-lib.ts). It runs the entire suite when it can't narrow the change, or when no nightly
// passed on both platforms in the last 72 hours. No option makes a run smaller.
//
// The record goes in the git directory, named after the commit's tree, and is never committed. The command
// prints a summary for the pull request. It never starts or stops Metro.
//
// Node runs this file directly (type stripping), so it uses only erasable TypeScript. The npm script passes
// --experimental-strip-types, because Node 22.12 to 22.17 don't strip types without it.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import {
  describeSimulator,
  formatPlan,
  formatSummary,
  fullSuite,
  gitHubArgs,
  judgeRun,
  metroProblem,
  placesToRun,
  readInventory,
  readPass,
  recordPath,
  replaces,
  requireNightly,
  type ListedTest,
  type RunRecord,
  type Selection,
  type Simulator,
} from './ios-run-lib.ts';
import { selectTests } from './ios-select-lib.ts';

const ROOT = join(import.meta.dirname, '..');
const SUITE = join(ROOT, 'test', 'mobilewright');

function fail(message: string): never {
  console.error(`ios-run: ${message}`);
  process.exit(1);
}

process.on('uncaughtException', (err) => fail(err instanceof Error ? err.message : String(err)));

/** In bytes. Node's default of 1 MB is too small for some files and replies. */
const MAX_OUTPUT = 100 * 1024 * 1024;

function read(command: string, ...args: string[]): string {
  return execFileSync(command, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: MAX_OUTPUT });
}

function git(...args: string[]): string {
  return read('git', ...args).replace(/\n$/, '');
}

function treeProblem(): string | null {
  return git('status', '--porcelain', '--untracked-files=all') === ''
    ? null
    : 'the working tree has uncommitted or untracked files';
}

async function checkMetro(): Promise<string | null> {
  let header: string | null;
  try {
    const reply = await fetch('http://localhost:8081/status', { signal: AbortSignal.timeout(10_000) });
    header = reply.headers.get('X-React-Native-Project-Root');
    await reply.body?.cancel();
  } catch {
    return 'Metro is not answering on 8081; start it with `npm start` at the root of this checkout';
  }
  return metroProblem(header, ROOT, realpathSync.native);
}

/** Fetches main and returns its commit. Refuses a branch that is behind it: a pass only counts up to date. */
function fetchMain(commit: string): string {
  git('fetch', '--quiet', 'origin', '+refs/heads/main:refs/remotes/origin/main');
  const main = git('rev-parse', 'refs/remotes/origin/main');
  if (git('merge-base', main, commit) !== main) fail('not started: the branch is behind main. Update it first.');
  return main;
}

/**
 * Every test in the suite, as Mobilewright lists it. Listing starts no device. It runs in another folder,
 * because Mobilewright edits the last HTML report in the one it runs in.
 */
function listTests(): ListedTest[] {
  const bin = join(SUITE, 'node_modules', '.bin', 'mobilewright');
  const args = ['test', '--list', '--reporter=json', '--config', join(SUITE, 'mobilewright.config.ts')];
  // The config wants a simulator, even to list.
  const env = {
    ...process.env,
    MOBILEWRIGHT_PLATFORM: 'ios',
    IOS_SIMULATOR_NAME: process.env.IOS_SIMULATOR_NAME || 'none',
  };
  return readInventory(execFileSync(bin, args, { cwd: tmpdir(), encoding: 'utf8', env, maxBuffer: MAX_OUTPUT }));
}

/** The tests that the change from `main` to `commit` needs. The working tree is clean, so its files are the commit's. */
function select(main: string, commit: string, inventory: ListedTest[]): Selection {
  // --no-renames lists both ends of a move: a deleted file and a new one.
  const fields = git('diff', '--name-status', '--no-renames', '-z', main, commit).split('\0');
  const status = new Map<string, string>();
  for (let i = 0; i + 1 < fields.length; i += 2) status.set(fields[i + 1], fields[i]);

  const tracked = git('ls-files', '-z', 'src', 'test/mobilewright').split('\0');
  const code = tracked.filter((path) => /\.(tsx?|json)$/.test(path));
  return selectTests(
    [...status].map(([path, letter]) => ({ path, deleted: letter === 'D' })),
    new Map(code.map((path) => [path, readFileSync(join(ROOT, path), 'utf8')])),
    (path) => (status.get(path) === 'A' ? null : read('git', 'show', `${main}:${path}`)),
    inventory,
  );
}

/** Runs these tests, or all if none is given. Returns the exit code and the JSON report, or null if none was written. */
function runSuite(places: string[]): { exitCode: number | null; report: string | null } {
  const dir = mkdtempSync(join(tmpdir(), 'ios-run-'));
  const file = join(dir, 'report.json');
  try {
    const { status, error } = spawnSync(
      'npm',
      ['run', 'test:ios', '--', ...places, '--forbid-only', '--reporter=list,html,json'],
      {
        cwd: SUITE,
        stdio: 'inherit',
        // Without HTML_OPEN=never, a failed run in a terminal serves its report and never exits, so it
        // would never be judged.
        env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: file, PLAYWRIGHT_HTML_OPEN: 'never' },
      },
    );
    if (error) throw error;
    return { exitCode: status, report: existsSync(file) ? readFileSync(file, 'utf8') : null };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function simulator(): Simulator {
  try {
    const list = execFileSync('xcrun', ['simctl', 'list', 'devices', '--json'], { encoding: 'utf8' });
    return describeSimulator(list, process.env.IOS_SIMULATOR_NAME ?? '');
  } catch {
    return { model: 'unknown', ios: 'unknown' };
  }
}

// Git's own list of the variables that point it at another repo, such as GIT_DIR.
for (const name of git('rev-parse', '--local-env-vars').split('\n')) delete process.env[name];

const options = process.argv.slice(2);
const unknown = options.find((option) => option !== '--list' && option !== '--full');
if (unknown) fail(`takes only --list and --full, not ${unknown}: the tests are never picked by hand.`);
const listOnly = options.includes('--list');
// In CI mode the config retries failed tests and waits longer, so a pass there means less.
if (process.env.CI) fail('CI is set, which turns on retries. Unset it and run again.');
const refusal = treeProblem() ?? (listOnly ? null : await checkMetro());
if (refusal) fail(`not started: ${refusal}.`);

const commit = git('rev-parse', 'HEAD');
const tree = git('rev-parse', 'HEAD^{tree}');
const main = fetchMain(commit);
const inventory = listTests();
const selection = options.includes('--full')
  ? fullSuite('asked for with --full', inventory)
  : select(main, commit, inventory);
const start = new Date();
const readGitHub = (path: string) => read('gh', ...gitHubArgs(git('remote', 'get-url', 'origin'), path));
const coverage = requireNightly(selection, inventory, readGitHub, start);
console.log(`${formatPlan(coverage, commit, main)}\n`);
if (listOnly) process.exit(0);

const record = recordPath(git('rev-parse', '--path-format=absolute', '--git-common-dir'), tree);

const { exitCode, report } = runSuite(placesToRun(coverage));
const { counts, notPassed, problems } = judgeRun(exitCode, report, coverage.tests);
if (notPassed > 0) rmSync(record, { force: true });

// A run takes long enough for the files or Metro to change under it.
if (git('rev-parse', 'HEAD') !== commit) problems.push('HEAD moved during the run');
for (const problem of [treeProblem(), await checkMetro()]) {
  if (problem) problems.push(problem);
}
if (problems.length > 0 || !counts) fail(`no pass recorded: ${problems.join('; ')}.`);

const pass: RunRecord = {
  ...coverage,
  main,
  commit,
  tree,
  startedAt: start.toISOString(),
  finishedAt: new Date().toISOString(),
  counts,
  simulator: simulator(),
};
const text = `${JSON.stringify(pass, null, 2)}\n`;
const paths = git('ls-files', '-z').split('\0');
if (!readPass(text, tree, paths)) fail('no pass recorded: the hook would not accept this record.');
const earlier = existsSync(record) ? readPass(readFileSync(record, 'utf8'), tree, paths) : null;
if (replaces(pass.kind, earlier)) {
  mkdirSync(dirname(record), { recursive: true });
  writeFileSync(record, text);
} else {
  console.log('\nios-run: these files already have a full pass, which stays on record.');
}
console.log(`\nios-run: passed. Paste this into the pull request:\n\n${formatSummary(pass)}`);
