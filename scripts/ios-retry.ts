// Decides whether a nightly's iOS job was dropped because GitHub had no macOS runner, and with --rerun
// queues that job again (.github/workflows/ui-tests-retry.yml). Without --rerun it only reads.
//
//   node scripts/ios-retry.ts <run-id> [--rerun]
//
// Node runs this file directly (type stripping), so it uses only erasable TypeScript.
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  findIosJob,
  reasonsNotToRetry,
  warningFor,
  type Annotation,
  type Job,
  type Reason,
  type Run,
  type RunList,
} from './ios-retry-lib.ts';

const REPO = 'repos/{owner}/{repo}'; // gh fills this in from the checkout's remote.

// A failed API call is a message, not a crash, and never leads to a retry.
process.on('uncaughtException', (err) => {
  console.error(`ios-retry: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});

function api(method: 'GET' | 'POST', path: string): string {
  try {
    return execFileSync('gh', ['api', '--method', method, `${REPO}/${path}`], {
      cwd: join(import.meta.dirname, '..'),
      encoding: 'utf8',
      maxBuffer: 10 * 1024 * 1024, // A full page of runs is over Node's default of 1 MB.
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    const stderr = String((err as { stderr?: unknown }).stderr ?? '').trim();
    throw new Error(`${method} ${path} failed: ${stderr || String(err)}`);
  }
}

/** Prints a result with its reasons, and adds it to the workflow run's summary. */
function report(result: string, reasons: Reason[] = []): void {
  const text = [result, ...reasons.map((reason) => `- ${reason.text}`)].join('\n');
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n\n`);
}

const [runId = '', flag, ...extra] = process.argv.slice(2);
if (!/^\d+$/.test(runId) || (flag !== undefined && flag !== '--rerun') || extra.length > 0) {
  console.error('usage: node scripts/ios-retry.ts <run-id> [--rerun]');
  process.exit(2);
}

const readRun = (): Run => JSON.parse(api('GET', `actions/runs/${runId}`));

/** The nightlies created since `run`, itself included. Asked for by time, because the list has no documented order. */
function readNightlies(run: Run): RunList {
  const query = `event=schedule&branch=main&created=%3E%3D${run.created_at}&per_page=100`; // %3E%3D is >=
  return JSON.parse(api('GET', `actions/workflows/ui-tests.yml/runs?${query}`));
}

const run = readRun();
// The jobs of the attempt just read, so a rerun started in between can't mix two attempts.
const jobsPath = `actions/runs/${runId}/attempts/${run.run_attempt}/jobs?per_page=100`;
const { jobs }: { jobs: Job[] } = JSON.parse(api('GET', jobsPath));
const ios = findIosJob(jobs);
const annotations: Annotation[] = ios
  ? JSON.parse(api('GET', `check-runs/${ios.id}/annotations?per_page=100`)) // A job's ID is its check run's ID.
  : [];
const judge = (current: Run) => reasonsNotToRetry(current, jobs, annotations, readNightlies(current));

const reasons = judge(run);
const retry = ios !== null && reasons.length === 0;
report(`Run ${runId}, attempt ${run.run_attempt}: ${retry ? `retry iOS job ${ios.id}` : 'no retry'}`, reasons);

const warning = warningFor(reasons);
if (warning) console.log(`::warning::${warning}`);

if (retry && flag === '--rerun') {
  // Judge again on a fresh run and list, because either may have changed. A nightly that starts between this
  // check and the POST can still be cancelled: the rerun call takes no condition. That is acceptable, because
  // the gap is about a second, nightlies are about a day apart, and the cancelled run stays visible.
  const changes = judge(readRun());
  if (changes.length === 0) {
    api('POST', `actions/jobs/${ios.id}/rerun`);
    report(`Queued iOS job ${ios.id} again.`);
  } else {
    report('Not queued, because the check just before the rerun failed:', changes);
  }
}
