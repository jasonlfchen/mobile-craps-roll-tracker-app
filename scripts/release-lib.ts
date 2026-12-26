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

/**
 * The first line that starts with "## [label]": where it starts and where the text after it begins,
 * or null. Plain string matching, so the label is never turned into a regular expression. The "]" must
 * follow the label, so 0.1.0 doesn't match "## [0.1.0-rc]".
 */
function findSection(changelog: string, label: string): { start: number; bodyStart: number } | null {
  const prefix = `## [${label}]`;
  let start = 0;
  while (start < changelog.length) {
    const newline = changelog.indexOf('\n', start);
    const lineEnd = newline === -1 ? changelog.length : newline;
    if (changelog.startsWith(prefix, start)) {
      return { start, bodyStart: newline === -1 ? lineEnd : lineEnd + 1 };
    }
    start = lineEnd + 1;
  }
  return null;
}

/** Where a section's notes end: the next "## " heading or the link definitions, as an index into `rest`. */
function notesEnd(rest: string): number {
  const end = rest.search(/^## |^\[[^\]]+\]: /m);
  return end === -1 ? rest.length : end;
}

/** The text under a "## [label]" heading up to the next heading or the link definitions, trimmed. */
function sectionBody(changelog: string, label: string, missing: string): string {
  const section = findSection(changelog, label);
  if (!section) throw new Error(missing);
  const rest = changelog.slice(section.bodyStart);
  return rest.slice(0, notesEnd(rest)).trim();
}

const NO_UNRELEASED = 'CHANGELOG.md has no "## [Unreleased]" heading.';

/** The text under "## [Unreleased]" up to the next "## " heading or the link definitions, trimmed. */
export function unreleasedNotes(changelog: string): string {
  return sectionBody(changelog, 'Unreleased', NO_UNRELEASED);
}

/** The notes under "## [version] - date", trimmed, for the GitHub Release body. */
export function releaseNotes(changelog: string, version: string): string {
  parseVersion(version);
  return sectionBody(changelog, version, `CHANGELOG.md has no "## [${version}]" section.`);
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
  parseVersion(version);
  const notes = unreleasedNotes(changelog);
  if (!notes) throw new Error('The "## [Unreleased]" section of CHANGELOG.md is empty: add the changes first.');
  if (findSection(changelog, version)) {
    throw new Error(`CHANGELOG.md already has a ${version} section.`);
  }

  const heading = findSection(changelog, 'Unreleased');
  if (!heading) throw new Error(NO_UNRELEASED);
  const before = changelog.slice(0, heading.start);
  const rest = changelog.slice(heading.bodyStart);
  const after = rest.slice(notesEnd(rest));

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
