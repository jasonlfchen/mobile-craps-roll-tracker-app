// Cuts a release: bumps the app version, moves the CHANGELOG.md "Unreleased" notes under it, commits
// "Release vX.Y.Z" and creates the tag. It never pushes; it prints the push command instead.
//
//   npm run release -- patch | minor | major | x.y.z   [--dry-run]
//   npm run release -- --tag-current                   [--dry-run]   (tag the version already set)
//
// Node runs this file directly (type stripping), so it uses only erasable TypeScript.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { cutRelease, nextVersion, releaseNotes } from './release-lib.ts';

const ROOT = join(import.meta.dirname, '..');
const APP_JSON = join(ROOT, 'app.json');
const PACKAGE_JSON = join(ROOT, 'package.json');
const CHANGELOG = join(ROOT, 'CHANGELOG.md');

function fail(message: string): never {
  console.error(`release: ${message}`);
  process.exit(1);
}

// A refusal from release-lib (empty Unreleased, version not higher, ...) is a message, not a crash.
process.on('uncaughtException', (err) => fail(err instanceof Error ? err.message : String(err)));

function git(...args: string[]): string {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
}

/** The GitHub repo URL from the changelog's existing [Unreleased] link, else from the origin remote. */
function repoUrl(changelog: string): string {
  const fromLink = /^\[Unreleased\]: (https:\/\/github\.com\/[^/\s]+\/[^/\s]+)\/compare\//m.exec(changelog);
  if (fromLink) return fromLink[1];
  const origin = git('remote', 'get-url', 'origin');
  const match = /github\.com[:/](.+?)(?:\.git)?$/.exec(origin);
  if (!match) fail(`origin is not a GitHub remote: ${origin}`);
  return `https://github.com/${match[1]}`;
}

function today(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const tagCurrent = args.includes('--tag-current');
const bump = args.find((a) => !a.startsWith('--'));
if (!tagCurrent && !bump) fail('say what to release: patch, minor, major, x.y.z, or --tag-current.');
if (tagCurrent && bump) fail('use either a bump or --tag-current, not both.');

const appJson = JSON.parse(readFileSync(APP_JSON, 'utf8'));
const packageJson = JSON.parse(readFileSync(PACKAGE_JSON, 'utf8'));
const current: string = appJson.expo.version;
if (packageJson.version !== current) {
  fail(`app.json says ${current} but package.json says ${packageJson.version}; make them match first.`);
}

// Release only a clean main that matches GitHub, so the tag points at a commit everyone has.
const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
if (branch !== 'main') fail(`releases are cut from main, not ${branch}.`);
if (git('status', '--porcelain') !== '') fail('the working tree has uncommitted changes.');
git('fetch', '--quiet', 'origin', 'main');
if (git('rev-parse', 'HEAD') !== git('rev-parse', 'origin/main')) {
  fail('local main differs from origin/main; pull or push first.');
}

const version = tagCurrent ? current : nextVersion(current, bump as string);
const tag = `v${version}`;
if (git('tag', '--list', tag) !== '') fail(`the tag ${tag} already exists.`);

const changelog = readFileSync(CHANGELOG, 'utf8');

if (tagCurrent) {
  const notes = releaseNotes(changelog, version);
  console.log(`release: tagging the current version ${version} at ${git('rev-parse', '--short', 'HEAD')}.`);
  console.log(`\n${notes}\n`);
  if (dryRun) {
    console.log('release: dry run, nothing written.');
    process.exit(0);
  }
  git('tag', '-a', tag, '-m', tag);
} else {
  const updated = cutRelease(changelog, { version, previous: current, date: today(), repoUrl: repoUrl(changelog) });
  console.log(`release: ${current} -> ${version}\n\n${releaseNotes(updated, version)}\n`);
  if (dryRun) {
    console.log('release: dry run, nothing written.');
    process.exit(0);
  }
  appJson.expo.version = version;
  writeFileSync(APP_JSON, `${JSON.stringify(appJson, null, 2)}\n`);
  writeFileSync(CHANGELOG, updated);
  // Updates package.json and the lockfile's root version together.
  execFileSync('npm', ['version', version, '--no-git-tag-version'], { cwd: ROOT, stdio: 'ignore' });
  git('add', 'app.json', 'package.json', 'package-lock.json', 'CHANGELOG.md');
  git('commit', '--quiet', '-m', `Release ${tag}`);
  git('tag', '-a', tag, '-m', tag);
}

console.log(`release: created ${tag}. Nothing is pushed. When ready:\n  git push origin main ${tag}`);
