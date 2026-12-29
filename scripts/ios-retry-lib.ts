// The decision behind scripts/ios-retry.ts: was the nightly's iOS job dropped because GitHub had no macOS
// runner? No I/O, so it is unit-tested in scripts/ios-retry-lib.test.ts. Plain, erasable TypeScript only:
// Node runs this file directly (type stripping), with no build step.

/** Reruns after the first attempt. GitHub raises run_attempt on every rerun, so this also stops a loop. */
export const MAX_RETRIES = 2;

const WORKFLOW = '.github/workflows/ui-tests.yml';
const NO_RUNNER = 'was not acquired by Runner';

// The fields used from GitHub's replies. All are optional: a missing one must mean no retry.
export interface Run {
  path?: string;
  event?: string;
  head_branch?: string | null;
  status?: string | null;
  conclusion?: string | null;
  run_attempt?: number;
  run_number?: number;
  created_at?: string;
}

/** One page of runs. `total_count` counts the runs on every page. */
export interface RunList {
  total_count?: number;
  workflow_runs?: Run[];
}

export interface Job {
  id?: number;
  run_attempt?: number;
  name?: string;
  conclusion?: string | null;
  steps?: unknown[];
}

export interface Annotation {
  annotation_level?: string | null;
  message?: string | null;
}

export interface Reason {
  rule: 'nightly' | 'failed' | 'attempt' | 'dropped' | 'annotation' | 'newest';
  text: string;
}

/** The job named "ios", or null if there is none or more than one. */
export function findIosJob(jobs: Job[]): Job | null {
  const ios = jobs.filter((job) => job.name === 'ios');
  return ios.length === 1 ? ios[0] : null;
}

/** The highest run number, in any order, or null if the list is empty, not all on this page or lacks a number. */
function newestRunNumber({ total_count: total, workflow_runs: runs = [] }: RunList): number | null {
  const numbers = runs.map((run) => run.run_number).filter((n): n is number => Number.isInteger(n));
  return numbers.length > 0 && numbers.length === total ? Math.max(...numbers) : null;
}

/**
 * Every reason not to queue the iOS job again. An empty list means retry. Takes the run, the jobs of its
 * latest attempt, the iOS job's annotations, and the nightlies created since the run, itself included.
 */
export function reasonsNotToRetry(run: Run, jobs: Job[], annotations: Annotation[], nightlies: RunList): Reason[] {
  const reasons: Reason[] = [];

  if (run.path !== WORKFLOW || run.event !== 'schedule' || run.head_branch !== 'main') {
    const found = `${run.path}, event ${run.event}, branch ${run.head_branch}`;
    reasons.push({ rule: 'nightly', text: `not a nightly ui-tests run on main (${found})` });
  }

  if (run.status !== 'completed' || run.conclusion !== 'failure') {
    const found = `status ${run.status}, conclusion ${run.conclusion}`;
    reasons.push({ rule: 'failed', text: `the run is not completed with a failure (${found})` });
  }

  const attempt = run.run_attempt;
  if (attempt === undefined || !Number.isInteger(attempt) || attempt < 1 || attempt > MAX_RETRIES) {
    reasons.push({ rule: 'attempt', text: `attempt ${attempt} is not one of the first ${MAX_RETRIES}` });
  }

  const ios = findIosJob(jobs);
  if (!ios) {
    reasons.push({ rule: 'dropped', text: 'the run does not have exactly one job named ios' });
  } else if (ios.conclusion !== 'cancelled' || ios.steps?.length !== 0) {
    const found = `conclusion ${ios.conclusion}, ${ios.steps?.length} steps`;
    reasons.push({ rule: 'dropped', text: `the iOS job was not cancelled before its first step (${found})` });
  } else if (ios.run_attempt !== attempt) {
    const found = `the iOS job is from attempt ${ios.run_attempt}, but the run is at attempt ${attempt}`;
    reasons.push({ rule: 'dropped', text: found });
  }

  if (!annotations.some((a) => a.annotation_level === 'failure' && a.message?.includes(NO_RUNNER))) {
    reasons.push({ rule: 'annotation', text: `no failure annotation on the iOS job says it "${NO_RUNNER}"` });
  }

  // Nightlies share a concurrency group, so rerunning an older one would cancel a newer one.
  const newest = newestRunNumber(nightlies);
  if (newest === null) {
    reasons.push({ rule: 'newest', text: 'it is unknown which nightly is the newest' });
  } else if (run.run_number !== newest) {
    reasons.push({ rule: 'newest', text: `run number ${run.run_number} is not the newest nightly, ${newest} is` });
  }

  return reasons;
}

/** What a person should look at when a single rule stopped the retry, or null. */
export function warningFor(reasons: Reason[]): string | null {
  if (reasons.length !== 1) return null;
  const [{ rule, text }] = reasons;
  if (rule === 'attempt')
    return `iOS got no runner again, and ${MAX_RETRIES} of ${MAX_RETRIES} retries are used up: ${text}.`;
  if (rule === 'annotation') return `iOS looks dropped, but ${text}. GitHub may have changed its wording.`;
  return null;
}
