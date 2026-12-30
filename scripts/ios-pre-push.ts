// The check behind .githooks/pre-push: stops a push that needs a local iOS run and has no recorded pass
// (AGENTS.md, "Changes to main"). It reads the pushed refs from stdin, as git gives them to the hook. It
// makes no network calls and never starts the suite. It imports nothing from node_modules, so it works in
// a clone without them.
//
// Node runs this file directly (type stripping), so it uses only erasable TypeScript. The hook passes
// --experimental-strip-types, because Node 22.12 to 22.17 don't strip types without it.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

import { judgePush, parsePushLines, readPass, recordPath, type PushFacts } from './ios-run-lib.ts';

function fail(message: string): never {
  console.error(`pre-push: ${message}`);
  process.exit(1);
}

process.on('uncaughtException', (err) => fail(err instanceof Error ? err.message : String(err)));

/** Runs git in the folder the hook was started in: the root of the worktree that is pushing. */
function git(...args: string[]): string {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).replace(/\n$/, '');
  } catch (err) {
    const stderr = String((err as { stderr?: unknown }).stderr ?? '').trim();
    throw new Error(stderr.split('\n')[0] || `git ${args[0]} failed`);
  }
}

/** Reads the facts for the pushed commit, which need not be HEAD. */
function lookUp(sha: string): PushFacts {
  const base = git('merge-base', 'refs/remotes/origin/main', sha);
  // --no-renames lists both ends of a move, so a file moved out of a covered folder still counts.
  const changedPaths = git('diff', '--name-only', '--no-renames', '-z', base, sha).split('\0').filter(Boolean);
  const commonDir = git('rev-parse', '--path-format=absolute', '--git-common-dir');
  const tree = git('rev-parse', `${sha}^{tree}`);
  const record = recordPath(commonDir, tree);
  const paths = git('ls-tree', '-r', '--name-only', '-z', tree).split('\0');
  return {
    changedPaths,
    main: git('rev-parse', 'refs/remotes/origin/main'),
    pass: existsSync(record) ? readPass(readFileSync(record, 'utf8'), tree, paths) : null,
  };
}

let blocked = false;
for (const ref of parsePushLines(readFileSync(0, 'utf8'))) {
  const { action, reason } = judgePush(ref, lookUp);
  if (action === 'ignore') continue;
  if (action === 'block') blocked = true;
  const label = { allow: 'ok', warn: 'WARNING', block: 'BLOCKED' }[action];
  console.error(`pre-push: ${label} ${ref.remoteRef.replace('refs/heads/', '')}: ${reason}`);
}
if (blocked) fail('nothing was pushed.');
