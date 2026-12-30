// Runs the entire iOS UI suite on the checked-out commit and records a pass:
//
//   npm run test:ios:record      (from test/mobilewright/, no arguments)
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
  formatSummary,
  fullSuite,
  judgeRun,
  metroProblem,
  readInventory,
  readPass,
  recordPath,
  type ListedTest,
  type RunRecord,
  type Simulator,
} from './ios-run-lib.ts';

const ROOT = join(import.meta.dirname, '..');
const SUITE = join(ROOT, 'test', 'mobilewright');

function fail(message: string): never {
  console.error(`ios-run: ${message}`);
  process.exit(1);
}

process.on('uncaughtException', (err) => fail(err instanceof Error ? err.message : String(err)));

function git(...args: string[]): string {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).replace(/\n$/, '');
}

/** In bytes. Node's default of 1 MB is too small for some files and replies. */
const MAX_OUTPUT = 100 * 1024 * 1024;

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

/** Runs every spec and returns the exit code and the JSON report, or null for a report that wasn't written. */
function runSuite(): { exitCode: number | null; report: string | null } {
  const dir = mkdtempSync(join(tmpdir(), 'ios-run-'));
  const file = join(dir, 'report.json');
  try {
    const { status, error } = spawnSync(
      'npm',
      ['run', 'test:ios', '--', '--forbid-only', '--reporter=list,html,json'],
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

if (process.argv.length > 2) fail('takes no arguments: only a run of the entire suite counts.');
// In CI mode the config retries failed tests and waits longer, so a pass there means less.
if (process.env.CI) fail('CI is set, which turns on retries. Unset it and run again.');
const refusal = treeProblem() ?? (await checkMetro());
if (refusal) fail(`not started: ${refusal}.`);

const commit = git('rev-parse', 'HEAD');
const tree = git('rev-parse', 'HEAD^{tree}');
const record = recordPath(git('rev-parse', '--path-format=absolute', '--git-common-dir'), tree);

const main = git('merge-base', 'refs/remotes/origin/main', commit);
const coverage = fullSuite('the command runs every test', listTests());
const startedAt = new Date().toISOString();
const { exitCode, report } = runSuite();
const { counts, notPassed, problems } = judgeRun(exitCode, report, coverage.tests);
if (notPassed > 0) rmSync(record, { force: true });

// The suite takes long enough for the files or Metro to change under it.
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
  startedAt,
  finishedAt: new Date().toISOString(),
  counts,
  simulator: simulator(),
};
const text = `${JSON.stringify(pass, null, 2)}\n`;
const paths = git('ls-files', '-z').split('\0');
if (!readPass(text, tree, paths)) fail('no pass recorded: the hook would not accept this record.');
mkdirSync(dirname(record), { recursive: true });
writeFileSync(record, text);
console.log(`\nios-run: pass recorded. Paste this into the pull request:\n\n${formatSummary(pass)}`);
