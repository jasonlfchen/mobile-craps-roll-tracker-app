// Pure helpers for scripts/release.ts: version arithmetic and the CHANGELOG.md rewrite. No I/O, so
// they are unit-tested in scripts/release-lib.test.ts. Plain, erasable TypeScript only: Node runs this
// file directly (type stripping), with no build step.

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

/** Parses "x.y.z" into numbers, or throws. Pre-release and build suffixes are not used here. */
export function parseVersion(version: string): [number, number, number] {
  const match = SEMVER.exec(version);
  if (!match) throw new Error(`Not a version of the form x.y.z: ${version}`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/**
 * The version after `current` for a bump of `patch`, `minor` or `major`, or an explicit "x.y.z"
 * that must be higher than `current`.
 */
export function nextVersion(current: string, bump: string): string {
  const [major, minor, patch] = parseVersion(current);
  if (bump === 'patch') return `${major}.${minor}.${patch + 1}`;
  if (bump === 'minor') return `${major}.${minor + 1}.0`;
  if (bump === 'major') return `${major + 1}.0.0`;
  const target = parseVersion(bump);
  if (compareVersions(bump, current) <= 0) {
    throw new Error(`${target.join('.')} is not higher than the current version ${current}`);
  }
  return bump;
}

/** Negative, zero or positive, as `a` is lower than, equal to or higher than `b`. */
export function compareVersions(a: string, b: string): number {
  const [pa, pb] = [parseVersion(a), parseVersion(b)];
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

const UNRELEASED_HEADING = /^## \[Unreleased\][^\n]*\n/m;

/** The text under "## [Unreleased]" up to the next "## " heading or the link definitions, trimmed. */
export function unreleasedNotes(changelog: string): string {
  const heading = UNRELEASED_HEADING.exec(changelog);
  if (!heading) throw new Error('CHANGELOG.md has no "## [Unreleased]" heading.');
  const rest = changelog.slice(heading.index + heading[0].length);
  const end = rest.search(/^## |^\[[^\]]+\]: /m);
  return (end === -1 ? rest : rest.slice(0, end)).trim();
}

/** The notes under "## [version] - date", trimmed, for the GitHub Release body. */
export function releaseNotes(changelog: string, version: string): string {
  const escaped = version.replace(/\./g, '\\.');
  const heading = new RegExp(`^## \\[${escaped}\\][^\\n]*\\n`, 'm').exec(changelog);
  if (!heading) throw new Error(`CHANGELOG.md has no "## [${version}]" section.`);
  const rest = changelog.slice(heading.index + heading[0].length);
  const end = rest.search(/^## |^\[[^\]]+\]: /m);
  return (end === -1 ? rest : rest.slice(0, end)).trim();
}

/**
 * Moves the Unreleased notes under a new "## [version] - date" heading, leaves an empty Unreleased
 * section, and updates the compare links at the bottom. `repoUrl` is https://github.com/owner/repo.
 */
export interface CutOptions {
  version: string;
  /** The version before this one, or null for the first release. */
  previous: string | null;
  /** YYYY-MM-DD */
  date: string;
  /** https://github.com/owner/repo */
  repoUrl: string;
}

export function cutRelease(changelog: string, { version, previous, date, repoUrl }: CutOptions): string {
  const notes = unreleasedNotes(changelog);
  if (!notes) throw new Error('The "## [Unreleased]" section of CHANGELOG.md is empty: add the changes first.');
  if (new RegExp(`^## \\[${version.replace(/\./g, '\\.')}\\]`, 'm').test(changelog)) {
    throw new Error(`CHANGELOG.md already has a ${version} section.`);
  }

  const heading = UNRELEASED_HEADING.exec(changelog);
  if (!heading) throw new Error('CHANGELOG.md has no "## [Unreleased]" heading.');
  const before = changelog.slice(0, heading.index);
  const rest = changelog.slice(heading.index + heading[0].length);
  const end = rest.search(/^## |^\[[^\]]+\]: /m);
  const after = end === -1 ? '' : rest.slice(end);

  let result = `${before}## [Unreleased]\n\n## [${version}] - ${date}\n\n${notes}\n\n${after}`;

  const unreleasedLink = `[Unreleased]: ${repoUrl}/compare/v${version}...HEAD`;
  const versionLink = previous
    ? `[${version}]: ${repoUrl}/compare/v${previous}...v${version}`
    : `[${version}]: ${repoUrl}/releases/tag/v${version}`;
  if (/^\[Unreleased\]: .*$/m.test(result)) {
    result = result.replace(/^\[Unreleased\]: .*$/m, `${unreleasedLink}\n${versionLink}`);
  } else {
    result = `${result.trimEnd()}\n\n${unreleasedLink}\n${versionLink}\n`;
  }
  return result.replace(/\n{3,}/g, '\n\n');
}
