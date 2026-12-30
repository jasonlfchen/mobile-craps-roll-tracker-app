# Changelog

All notable changes to the app are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html). While the version is 0.x, a minor
release may include breaking changes (such as a data migration that can't be undone).

## [Unreleased]

## [0.1.1] - 2026-12-30

### Changed

- Maintenance only: no visible changes.

### Security

- The release scripts find changelog sections by plain text instead of building a regular expression from
  the version, and refuse a version that isn't x.y.z (CodeQL regex-injection alerts).
- react-native-svg's css-select is overridden to 7.0.0, which brings domutils 4.1.2 and css-what 8.1.0 and
  fixes their high and moderate advisories. The domutils audit allowlist entries are removed.
- The wdio comparison suite moves to Appium 4 (UiAutomator2 10.12, XCUITest 13.15), which brings every
  axios copy in its dev dependencies to 1.22.0 or newer and fixes the axios advisory.
- glob and minimatch in the root dev tools (Jest, coverage, @expo/fingerprint) are overridden to 14.0.9 and
  11.0.28, fixing their moderate advisories. The project fingerprint is unchanged.
- The wdio suite overrides glob to 14.0.9, minimatch to 11.0.24 and css-what to 8.1.0, fixing the moderate
  advisories known at the time. A newer moderate minimatch advisory in this test-only suite is still open
  (#66). The domutils advisories stay open until cheerio supports domutils 4.
- jsdom in the test tools (jest-expo's unused jsdom environment) is overridden to 31.3.0 and @types/jsdom to
  30.0.0, bringing parse5 8.1.1 and fixing its high advisory.
- node-forge in Expo's command-line tools moves to 1.5.0, fixing one moderate and two low advisories. The
  project fingerprint is unchanged.

## [0.1.0] - 2026-12-26

The first versioned release: the app as it stands, still a work in progress.

### Added

- Sessions with a name, notes and a dice set, set by hand or from ten presets (Hardways, 3V, 2V,
  Crossed, Straight and Parallel 6s, All 7). Impossible die orientations are rejected.
- Choosing a session: tap to preview it on the Sessions tab, double-tap to open the Roll tab, swipe left
  to delete.
- Roll logging with a six-face keypad, die face artwork, and edit, delete and undo in the roll history.
  Each roll shows its axis zone, pitch (P/S/X), double pitch and hard ways.
- Stats: roll count, SRR and BSR tiles against the probable values, a running SRR chart, a dice
  influence section and a number distribution table with a 2 standard deviation range. Sections
  collapse, and the choice is remembered.
- Dice Coach: a plain-language description of the active session, an optional written recap from a
  model, and the Edge finder, which tests every single bet on your own rolls and can ask for strategy
  ideas.
- Betting: replays the active session through a named strategy from a starting bankroll.
- Offline storage in SQLite with versioned migrations; no backend.
- Tests and CI: Jest unit, property and statistical tests; model evals with a calibrated judge;
  Mobilewright UI tests on Android and iOS; a WebdriverIO comparison suite; CodeQL, a dependency audit
  gate, Dependabot and a gitleaks pre-commit hook.

[Unreleased]: https://github.com/jasonlfchen/mobile-craps-roll-tracker-app/compare/v0.1.1...HEAD
[0.1.1]: https://github.com/jasonlfchen/mobile-craps-roll-tracker-app/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/jasonlfchen/mobile-craps-roll-tracker-app/releases/tag/v0.1.0
