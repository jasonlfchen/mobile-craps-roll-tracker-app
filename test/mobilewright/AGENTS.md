# AGENTS.md: UI tests (Mobilewright)

This folder holds end-to-end UI tests for the craps roll tracker app. It is a separate
package with its own `package.json`, `tsconfig.json` and `node_modules`. The root
`AGENTS.md` (Expo/React Native app rules) still applies; this file only adds rules for
this folder.

## Scope

- Work from `test/mobilewright/`. Run installs and tests here, not at the repo root.
- Jest unit tests live beside the app source in the repo-root `src/` and are not run from this folder.

## Commands

```bash
npm install     # install mobilewright (this folder only)
npm run test:android   # ../scripts/run-android.sh: fresh boot + clear app data, mobilewright test, shut the emulator down
npm run test:ios       # ../scripts/boot-simulator.sh (boot and clear app data) && mobilewright test on iOS
npm run test:ios:record   # test:ios with the tests a clean commit needs, and records a pass (../../scripts/ios-run.ts)
npm run test:ios:record -- --list   # prints those tests, the reasons and the Android command; runs nothing
npm run test:ios:record -- --full   # the same as test:ios:record, with the entire suite
npm test        # runs `mobilewright test` on the emulator in ANDROID_AVD_NAME (no boot or reset)
npx mobilewright test --grep @smoke          # filter by tag (regex, Playwright matching)
npx mobilewright test --grep-invert @critical
```

- HTML reports go to `mobilewright-report/` (gitignored).
- The app must be installed on the target before tests run. From the repo root, run
  `npx expo run:android -d "$ANDROID_AVD_NAME"` or `npx expo run:ios --no-bundler --device "$IOS_SIMULATOR_NAME"`.
- Only `npm run test:ios:record` counts as the pre-merge run (root `AGENTS.md`, "Changes to main"). Plain `npm run test:ios`, a filtered run, `test:ios:ci-sim` and any `test/wdio` run don't.

## Targets

- Android by default. `MOBILEWRIGHT_PLATFORM=ios` (set by `npm run test:ios`) targets iOS; `src/platform.ts` reads it for the config and fixtures.
- The emulator under test is the AVD named in the `ANDROID_AVD_NAME` environment variable. Each developer sets it per machine (see README). The config refuses to run without it.
- Only test on the emulator in `ANDROID_AVD_NAME`. Never run, clear or wipe any other emulator. On the owner's machine that means `Medium_Phone_API_35` is for manual testing.
- The iOS simulator under test is the one whose UDID is in `IOS_SIMULATOR_NAME`. Never boot, install on, clear or erase any other simulator. `IOS_MANUAL_NAME` holds the UDID of the owner's manual-testing simulator: the config and `../scripts/boot-simulator.sh` refuse to run if the two match.
- `IOS_CI_SIMULATOR_NAME` holds the UDID of a simulator that mirrors CI's iOS device (an iPhone 17 on the runtime CI used, currently iOS 26.5). Use it only to troubleshoot a failure that happens in CI but not locally, with `npm run test:ios:ci-sim` (add a spec or `--grep` after `--`). CI uses the runner's newest runtime (the "Creating a simulator: …" line in its log), so check that it still matches before trusting a result from it.
- `npm run test:android` is the way to run the tests. `../scripts/run-android.sh` (shared with `test/wdio`) runs `../scripts/boot-emulator.sh`, which boots the emulator fresh (`-no-snapshot`) if it isn't running, waits for it to settle (load average below 1.5, at most 3 minutes) and clears the app's data, then `../scripts/warm-up-app.sh` (one app launch so Metro builds the bundle before the first spec), then `mobilewright test`, then always shuts the emulator down (`../scripts/stop-emulator.sh`), so every test session starts on a restarted emulator. A long-running emulator slows down and drops taps. Plain `npx mobilewright test` leaves the emulator up, for quick reruns.
- The `preflight` auto fixture in `src/fixtures/base.ts` checks that the app is installed and Metro is running before each test. Keep it in the base fixture; don't move these checks back into the scripts.
- "Clean state" means clearing the app's data (`pm clear`). The scripts above cold-boot the `ANDROID_AVD_NAME` emulator (`-no-snapshot`: a fresh Android start, app and data kept) and shut it down after the tests; that is allowed. Never wipe a device (e.g. `emulator -avd <name> -wipe-data`), or cold-boot any other device, without the user's explicit permission, even in auto mode.
- On iOS, "clean state" empties the app's data container and recreates the standard folders (`tmp`, `Library/Caches`, ...). Without them the debug app can't save its JS bundle and opens on a red error screen. The `app` fixture does this after every `app.clearData()`. Never `xcrun simctl erase` a simulator.
- If `npm test` is run directly, the emulator must already be online. Mobilewright never boots one.
- Bundle/package IDs come from the root `app.json`:
  - Android: `com.anonymous.crapsrolltracker`
  - iOS: `com.anonymous.craps-roll-tracker`

## Folder structure

- All paths described are relative to this folder
- `src/pageobjects/` — Screen classes (one file per screen)
- `src/fixtures/` — Custom fixtures extending base test
- `src/utils/` — Pure helpers, no test logic (`*.ts`, such as `sample-sessions.ts`)
- `src/assertions/` — Assertion helpers (`<screen>.assertions.ts`). The one place outside `tests/` that may call `expect()`.
- `tests/` — One spec per screen, named after the app's screen file in the repo-root `src/screens/` (`new-session.spec.ts`, `roll.spec.ts`, `stats.spec.ts`, `sessions/sessions.spec.ts`)
- `tests/data/` — JSON test data. Name each file for what it holds (`session.json`, `rolls.json`), not for the spec or screen that uses it, so specs can share it.
- `specs/` — Planner output (Markdown plans)

## Conventions

- Import test from `src/fixtures/base.ts`, never from `@mobilewright/test` directly
- Start each test from a clean app with the `launchClean` fixture (`test.beforeEach(async ({ launchClean }) => { await launchClean(); })`): it clears the app's data, launches it and waits up to 60 s for the first screen, and records the launch time in the report. Don't call `app.clearData()` and `device.launchApp()` directly in a spec.
- Use `test.describe` per feature area
- One logical assertion group per test
- Use `test.step` for readability when a flow has more than 3 actions
- File names: kebab-case (`add-new-session.spec.ts`)
- Each test must be independent and reset any state it changes.
- No function declarations in `tests/**/*.spec.ts`: no `function` statements and no named arrow functions such as `const x = () => …`. Helpers go under `src/**`: actions in the screen class, `expect()` helpers in `src/assertions/`, pure helpers in `src/utils/`. The only functions allowed in a spec are the inline callbacks passed to `test`, `test.step`, hooks, or a screen method.
- Do not change app source from this folder. The only exception is adding a `testID` to one element after the user approves (see Locator priority).

## Locator priority (STRICT — do not deviate)

1. `getByRole` with accessible name
2. `getByLabel` for form fields
3. `getByTestId` (attribute is `testID`). If the element has no role, label or `testID` that works, stop and ask the user. With approval, add a `testID` to that one element in the app source; make no other app change.
4. `getByText` only for genuinely static UI text

## Screen class contract

- One class per screen, extends `BaseScreen` (`src/pageobjects/base.screen.ts`)
- Constructor takes `screen: Screen` only
- New screens are named `*.screen.ts` such as `stats.screen.ts`
- Declare locators as `readonly` fields and assign them in the constructor (e.g. `readonly sessionNameInput: Locator;`, with `Locator` imported from `mobilewright`)
- Action methods return `Promise<void>` OR the next screen
- No `expect()` calls inside screen classes — assertions belong in tests
- No business logic in tests — put actions in screen classes, assertion helpers in `src/assertions/` and pure helpers in `src/utils/`
- After changing a function in a Mobilewright page object, assertion or util, rerun the tests that use it, on
  Android, then iOS. `npm run test:ios:record -- --list` names them and prints the Android command. Rerun
  after the last edit, not an earlier one.

## Docs

- Mobilewright: https://mobilewright.dev/docs/ and https://github.com/mobile-next/mobilewright
- Check these instead of relying on memory for API details.
- Mobilewright 1.3.0 is patched with patch-package (`patches/`, applied on `npm install`/`npm ci`): `locator.doubleTap()` sends mobilecli's native `device.io.doubletap` instead of two separate taps, which arrive about 0.5 s apart on iOS. Keep `mobilewright` pinned to the patched version. Drop the patch once a Mobilewright release does this itself.

## Test Planning

Use this mode only when asked to explore the app and write a plan. Your only job is to explore a running mobile application with mobile-mcp on an android emulator and produce a numbered, human-readable Markdown test plan that Generator mode will later turn into real Mobilewright tests.

You do NOT write test code. You do NOT modify any file except `specs/*.md`.

### Numbering rule (STRICT)

Use two-part numbers: `<feature-group>.<scenario>`.
- `1.1`, `1.2`, `1.3` — all scenarios for the first feature area
- `2.1`, `2.2` — scenarios for the second feature area

The Generator will reference scenarios by these numbers. Names are ambiguous, numbers are not.

### Quality checklist before saving

- Every scenario has at least one meaningful assertion (not just "screen loaded")
- Scenarios are independent — none depends on another running first
- Edge cases are listed even if not turned into scenarios
- Preconditions are explicit
- Every scenario has a priority and at least one tag; every P0 scenario includes `@critical`

### Do not overwrite existing plans

If `specs/<feature-name>.md` already exists, ask before overwriting.

### Output format — MANDATORY

Save every plan to `specs/<feature-name>.md` where `<feature-name>` is kebab-case. A plan covers one feature or user flow and may span several screens; it is not tied to a screen.

Every plan file must follow this structure:

    # Test Plan: <Feature Name>

    **Target:** <App under test>
    **Date:** <YYYY-MM-DD>

    ## Overview
    <2-3 sentence summary>

    ## Preconditions
    - <Every precondition needed before any scenario runs>

    ## Scenarios

    ### Scenario 1.1 — <Short title>
    - **Priority:** P0 | P1 | P2
    - **Tags:** one or more of `@smoke`, `@regression`, `@critical`
    - **Preconditions:** <State the app must be in>
    - **Steps:**
      1. <Action> — expected: <Observable result>
      2. <Action> — expected: <Observable result>
    - **Assertions:**
      - <At least one meaningful, non-trivial check>
    - **Edge cases considered:** <bullet list>

    ## Not covered (and why)
    - <Anything deliberately left out — say why>

Tag meanings:
- `@smoke`: the happy path of a feature. The test does the main thing with the input it needs and checks that it worked, such as creating a session with the required fields and checking that it was created. One test can cover more than one feature.
- `@critical` — must pass before shipping.
- `@regression` — everything else.

Priority (`P0`–`P2`) is a planning label. It also goes into the generated test as an annotation (see Test Generation), so reports show it.

## Test Generation

Your job is to take a plan scenario from `specs/*.md` and produce a runnable mobilewright test spec that strictly follows framework conventions.

### Imports
- Import screen classes from `src/pageobjects/`
- Import test data from `tests/data/`
- No inline test data — always load from `tests/data/*.json`

### File naming and location
- Test file names: kebab-case, ending in `.spec.ts`
- One screen per spec file, named after the app's screen file. User-flow specs that span several screens will be added later; ask before placing one.
- One feature area per describe block
- Copy the scenario's tags and priority onto each test:
  `test('creates a session', { tag: ['@smoke', '@critical'], annotation: { type: 'priority', description: 'P0' } }, async ({ screen }) => { ... })`
  `Tags` go in the `tag` option (a string or array), and the priority goes in `annotation`.

## When you (the agent) are unsure

- Ask a clarifying question before generating code
- Prefer a smaller, focused change over a big refactor
- Generation may create the spec, the screen class and the screen's `src/assertions/<screen>.assertions.ts` for the scenario being generated. Ask before creating any other missing file.
