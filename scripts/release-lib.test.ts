import { compareVersions, cutRelease, nextVersion, releaseNotes, unreleasedNotes } from './release-lib';

const REPO = 'https://github.com/owner/repo';

const CHANGELOG = `# Changelog

Intro text.

## [Unreleased]

### Fixed

- A fix.

## [0.1.0] - 2026-12-26

### Added

- Everything.

[Unreleased]: ${REPO}/compare/v0.1.0...HEAD
[0.1.0]: ${REPO}/releases/tag/v0.1.0
`;

describe('nextVersion', () => {
  test('a patch bump on 0.x raises only the last number', () => {
    expect(nextVersion('0.1.0', 'patch')).toBe('0.1.1');
  });

  test('a minor bump on 0.x raises the middle number and resets the patch', () => {
    expect(nextVersion('0.1.7', 'minor')).toBe('0.2.0');
  });

  test('a major bump from 0.x goes to 1.0.0', () => {
    expect(nextVersion('0.9.3', 'major')).toBe('1.0.0');
  });

  test('an explicit version is accepted when it is higher', () => {
    expect(nextVersion('0.1.0', '0.3.0')).toBe('0.3.0');
  });

  test('an explicit version that is not higher is refused', () => {
    expect(() => nextVersion('0.2.0', '0.2.0')).toThrow('not higher');
    expect(() => nextVersion('0.2.0', '0.1.9')).toThrow('not higher');
  });

  test('anything else is refused', () => {
    expect(() => nextVersion('0.1.0', 'v0.2.0')).toThrow('x.y.z');
    expect(() => nextVersion('0.1.0', 'minor-ish')).toThrow('x.y.z');
  });
});

describe('compareVersions', () => {
  test('compares numerically, not as text', () => {
    expect(compareVersions('0.10.0', '0.9.0')).toBeGreaterThan(0);
    expect(compareVersions('1.0.0', '1.0.0')).toBe(0);
    expect(compareVersions('1.2.3', '1.10.0')).toBeLessThan(0);
  });
});

describe('cutRelease', () => {
  const cut = cutRelease(CHANGELOG, { version: '0.1.1', previous: '0.1.0', date: '2027-01-05', repoUrl: REPO });

  test('the Unreleased notes move under the new version with its date, and Unreleased is left empty', () => {
    expect(cut).toContain('## [Unreleased]\n\n## [0.1.1] - 2027-01-05\n\n### Fixed\n\n- A fix.\n\n## [0.1.0]');
    expect(unreleasedNotes(cut)).toBe('');
  });

  test('older sections and the intro are kept as they were', () => {
    expect(cut.startsWith('# Changelog\n\nIntro text.\n\n')).toBe(true);
    expect(releaseNotes(cut, '0.1.0')).toBe('### Added\n\n- Everything.');
  });

  test('the compare links point Unreleased at the new tag and the new version at the previous one', () => {
    expect(cut).toContain(`[Unreleased]: ${REPO}/compare/v0.1.1...HEAD\n`);
    expect(cut).toContain(`[0.1.1]: ${REPO}/compare/v0.1.0...v0.1.1\n`);
    expect(cut).toContain(`[0.1.0]: ${REPO}/releases/tag/v0.1.0\n`);
    expect(cut.match(/^\[Unreleased\]:/gm)).toHaveLength(1);
  });

  test('an empty Unreleased section is refused', () => {
    expect(() => cutRelease(cut, { version: '0.1.2', previous: '0.1.1', date: '2027-01-06', repoUrl: REPO })).toThrow(
      'empty',
    );
  });

  test('a version that already has a section is refused', () => {
    expect(() =>
      cutRelease(CHANGELOG, { version: '0.1.0', previous: '0.0.9', date: '2027-01-06', repoUrl: REPO }),
    ).toThrow('already has');
  });

  test('a version that is not x.y.z is refused before it is used, so regex characters do nothing', () => {
    for (const version of ['1.0.0|.*', '0.1.0\\', '(a+)+']) {
      expect(() => cutRelease(CHANGELOG, { version, previous: '0.1.0', date: '2027-01-06', repoUrl: REPO })).toThrow(
        'Not a version',
      );
    }
  });

  test('a changelog with no links gets them added', () => {
    const plain = '# Changelog\n\n## [Unreleased]\n\n- First.\n';
    const result = cutRelease(plain, { version: '0.1.0', previous: null, date: '2027-01-01', repoUrl: REPO });
    expect(result).toContain(`[Unreleased]: ${REPO}/compare/v0.1.0...HEAD\n[0.1.0]: ${REPO}/releases/tag/v0.1.0\n`);
  });
});

describe('releaseNotes', () => {
  test('returns just that version section, for the GitHub Release body', () => {
    expect(releaseNotes(CHANGELOG, '0.1.0')).toBe('### Added\n\n- Everything.');
  });

  test('a missing version is refused', () => {
    expect(() => releaseNotes(CHANGELOG, '9.9.9')).toThrow('no "## [9.9.9]"');
  });

  test('a version that is not x.y.z is refused, so regex characters do nothing', () => {
    for (const version of ['1.0.0|.*', '0.1.0\\', '0.1.0]']) {
      expect(() => releaseNotes(CHANGELOG, version)).toThrow('Not a version');
    }
  });

  test('only the exact version matches, not a longer one that starts with it or ends with it', () => {
    const changelog = `## [Unreleased]

## [10.1.0] - 2027-03-01

- Ten.

## [0.1.0-rc] - 2027-02-01

- Candidate.

## [0.1.0] - 2027-01-01

- The real one.
`;
    expect(releaseNotes(changelog, '0.1.0')).toBe('- The real one.');
  });
});
