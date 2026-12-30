# Craps Roll Tracker: UI tests

End-to-end UI tests for the Craps Roll Tracker app, written with [Mobilewright](https://mobilewright.dev/docs/) (Playwright-based) and TypeScript. The tests run on an Android emulator or an iOS simulator that you choose.

## Prerequisites

| Tool | Version | Notes |
| --- | --- | --- |
| Node.js | 22.12+ | Mobilewright requires Node 22.12 or later. Developed on Node 26.15.0. |
| npm | Bundled with Node.js | Developed on npm 11.21.3. |
| Android SDK | Current | Needs the `emulator` and `adb` tools. Found through `ANDROID_HOME`, or at `~/Library/Android/Sdk` or `~/Android/Sdk`. |
| Android emulator (AVD) | API 35 | Any AVD you create in Android Studio. Pixel 9 images work well. |
| JDK | 17 | Needed to build the app with `npx expo run:android`. |
| Xcode (iOS only) | 27+ | With its license accepted and an iOS simulator runtime installed. |

Use an emulator that you don't use for manual testing. The tests clear the app's data on the emulator you select.

### iOS simulator setup

1. Create a simulator just for the tests (Xcode › Window › Devices and Simulators, or `xcrun simctl create`) and find its UDID with `xcrun simctl list devices`.
2. Export it, and the UDID of the simulator you use by hand, in `~/.zshrc`:

   ```sh
   export IOS_SIMULATOR_NAME="<UDID of the test simulator>"
   export IOS_MANUAL_NAME="<UDID of your manual-testing simulator>"
   ```

   The tests only ever touch `IOS_SIMULATOR_NAME`, and refuse to run if it equals `IOS_MANUAL_NAME`.

   Optional: a simulator that mirrors CI's iOS device, for failures that only happen in CI. CI creates
   an iPhone 17 on the runner's newest runtime (see "Creating a simulator: …" in its log; iOS 26.5 as of
   December 2026). Install that runtime (`xcodebuild -downloadPlatform iOS -buildVersion 26.5`),
   create the device, and export its UDID as `IOS_CI_SIMULATOR_NAME`. To run on it, point the tests at
   it with `npm run test:ios:ci-sim`. Install the app on it first, as for the test simulator:
   `npx expo run:ios --no-bundler --device "$IOS_CI_SIMULATOR_NAME"` from the repository root.
3. Boot it and install the app. From this folder run `bash ../scripts/boot-simulator.sh`, then from the repository root:

   ```sh
   npx expo run:ios --no-bundler --device "$IOS_SIMULATOR_NAME"
   ```

   Metro must be running on port 8081 (`npm start` at the repository root).
4. Run `npm run test:ios` from this folder.

## Environment setup

1. Choose the emulator to test on. List the AVDs installed on your machine:

   ```sh
   ~/Library/Android/Sdk/emulator/emulator -list-avds
   ```

2. Export the AVD name as `ANDROID_AVD_NAME`. Add the line to `~/.zshrc` so it persists:

   ```sh
   export ANDROID_AVD_NAME="Pixel_9_API_35"
   ```

   The config refuses to run without this variable, so the tests never run on an emulator you didn't choose.

3. Install the test dependencies from `package-lock.json`:

   ```sh
   cd test/mobilewright
   npm ci
   ```

4. Install the app on your emulator. Run this from the repository root, not from this folder. It builds the Expo dev build and starts Metro on port 8081:

   ```sh
   npx expo run:android -d "$ANDROID_AVD_NAME"
   ```

   Metro must stay running while the tests run. If you need it again, run `npm start` at the repository root.

5. Check the setup with a type check. This needs no emulator:

   ```sh
   npx tsc --noEmit
   ```

   It should finish with no output and exit code 0.

## Running the tests

All commands run from `test/mobilewright/`.

| Command | What it does |
| --- | --- |
| `npm run test:android` | Boots `ANDROID_AVD_NAME` fresh (no snapshot) in a clean state if it isn't running, waits for it to settle, launches the app once so Metro has the bundle ready (`../scripts/warm-up-app.sh`, when Metro is up), runs every spec, then shuts the emulator down so the next run starts on a restarted one (`../scripts/run-android.sh`). This is the normal way to run the tests. |
| `npm run test:android -- --grep @smoke` | The same, for tests tagged `@smoke`. Arguments after `--` go to `mobilewright test`. |
| `npm run test:ios` | Boots `IOS_SIMULATOR_NAME` if it isn't running and clears the app's data (`../scripts/boot-simulator.sh`), then runs every spec on it. |
| `npm run test:ios:record` | Runs `test:ios` with the tests the checked-out commit needs, records a pass in the git directory (never committed) and prints a summary for the pull request. It compares the commit with `origin/main` and picks the `@smoke` tests and every test the change touches (`../../scripts/ios-select-lib.ts`). It runs the entire suite when it can't narrow the change, or when `gh` shows no nightly that passed on both platforms in the last 72 hours. The branch must be up to date with main. It needs a clean working tree and Metro on 8081 serving this checkout, and records nothing unless every test passed: a failed, flaky or skipped test, or one marked `test.fail()`, is not a pass. |
| `npm run test:ios:record -- --list` | Prints the tests that `test:ios:record` would run, the reason for each and the command for the same tests on Android. It runs nothing, but the change must be committed. |
| `npm run test:ios:record -- --full` | The same as `test:ios:record`, with the entire suite. No option picks fewer tests. |
| `npm run test:ios:ci-sim` | Same as `test:ios`, on the CI-like simulator in `IOS_CI_SIMULATOR_NAME` (iPhone 17 on CI's iOS). Pass a spec or `--grep` after `--`, e.g. `npm run test:ios:ci-sim -- tests/betting.spec.ts`. |
| `npm test` | Runs every spec on an emulator that is already online. It doesn't start one or clear the app's data. |
| `npx mobilewright test tests/basic-user-flow.spec.ts` | A single spec file. |
| `npx mobilewright test --grep-invert @critical` | Every test without the `@critical` tag. |

`tests/sample-sessions.spec.ts` needs a dev build, because it presses the "Load sample sessions (dev only)" button on the Sessions screen. That button is only rendered in `__DEV__` builds. It loads the four BoneTracker sessions, and the spec checks each one's roll count, SRR and BSR against `tests/data/bonetracker-sessions.json`. Seeding takes several seconds on the emulator, so the spec waits up to 60 s for the result alert.

Each test also clears the app's data before it starts, so tests don't depend on each other. Before every test, the `preflight` fixture in `src/fixtures/base.ts` checks that the app is installed and Metro is running. If either check fails, the test stops with the command that fixes it. Mobilewright writes an HTML report to `mobilewright-report/`.

### Adding another script

`../scripts/run-android.sh` boots, runs the command it is given, and shuts the emulator down. To run tests in another way, wrap the command the same way:

```json
"test:smoke": "bash ../scripts/run-android.sh mobilewright test --grep @smoke"
```

Plain `npx mobilewright test` leaves the emulator running, which is handy for quick reruns.

To reset the app by hand, use the serial that `adb devices` shows for your emulator:

```sh
adb -s <serial> shell pm clear com.anonymous.crapsrolltracker
```

### Tags

Tags are set on each test. Mobilewright has no suites block, so you filter with `--grep`.

| Tag | Meaning |
| --- | --- |
| `@smoke` | The happy path of a feature. The test does the main thing with the input it needs and checks that it worked, such as creating a session with the required fields and checking that it was created. One test can cover more than one feature. |
| `@critical` | Must pass before shipping. |
| `@regression` | Everything else. |

The `basic-user-flow` spec carries `@smoke` and `@critical`.

## Folder structure

```
test/mobilewright/
├── scripts/
├── specs/
├── src/
│   ├── fixtures/
│   ├── pageobjects/
│   └── utils/
└── tests/
    └── data/
```

- **`scripts/`**: `ci-run-android.sh` and `ci-run-ios.sh`, the CI entry points for the Android and iOS jobs in `.github/workflows/ui-tests.yml`. `ci-run-ios.sh` calls `start-ios-agent.sh`, which installs and starts Mobilewright's on-device agent, because that is slow on a new simulator, and checks it with two cold starts of the app in a row, right before the specs. The device scripts live one level up in `test/scripts/`, shared with the WebdriverIO suite: `npm run test:android` runs `run-android.sh`, which calls `boot-emulator.sh` (boots the emulator named in `ANDROID_AVD_NAME` fresh, with `-no-snapshot`, and clears the app's data), then `mobilewright test`, then `stop-emulator.sh` (shuts that emulator down). `android-common.sh` holds the SDK lookup and AVD matching they share. `boot-simulator.sh` does the same for the iOS simulator in `IOS_SIMULATOR_NAME`, for `npm run test:ios`. Neither runs tests.
- **`specs/`**: test plans in Markdown. Each plan lists scenarios with priority, tags, steps and assertions. Generated tests follow these plans.
- **`src/fixtures/`**: the shared `test` and `expect` used by every spec. Import them from here, not from `@mobilewright/test`.
- **`src/pageobjects/`**: screen classes. `base.screen.ts` holds the shared base class and tab helper. Each app screen has its own `*.screen.ts` class that holds its locators and actions.
- **`src/utils/`**: helper functions with no test logic.
- **`tests/`**: spec files, named in kebab-case with a `.spec.ts` suffix.
- **`tests/data/`**: JSON test data. Each file is named for what it holds, so specs can share it.

Root files in this folder:

- **`AGENTS.md`**: rules for AI agents working in this folder. Covers the locator priority, screen class conventions, and the plan and test generation modes.
- **`mobilewright.config.ts`**: selects the emulator named in `ANDROID_AVD_NAME`, or with `MOBILEWRIGHT_PLATFORM=ios` the simulator in `IOS_SIMULATOR_NAME`, reads the app's ids from the root `app.json`, and sets the HTML reporter.
- **`package.json`** and **`package-lock.json`**: dependencies, plus the `test`, `test:android` and `test:ios` scripts. Use `npm ci` for a reproducible install.
- **`tsconfig.json`**: TypeScript settings for the spec files, source folder and config.

Generated and ignored by git: `node_modules/`, `mobilewright-report/` and `test-results/`.

## Known issues

- `npm run test:android` never starts a second copy of an emulator that is already running. It waits for adb to see the running one, and restarts the adb server once if needed. If adb still can't see it, the script exits and asks you to quit that emulator window and rerun.
- The emulator's adb serial can change while it restarts (`emulator-5554` and `emulator-5556` take turns). The script waits for the serial to hold still before the tests start.
- Mobilewright's `mobilecli` daemon caches device serials. If it's still running from before an emulator restart, tests can fail with `adb: device 'emulator-5556' not found`. Stop it with `pkill -f mobilecli` and rerun. It restarts on demand.
- The Stats sections spec (`tests/stats.spec.ts`) collapses and expands all six sections in one pass and takes about a minute. Its tests set a longer timeout, because the default 30 s, which Android keeps locally, is too short for that many device round trips.
- On iOS, rows scrolled off the top of the screen drop out of the accessibility tree, rows below it stay in, and lists scroll under the translucent tab bar. `scrollTo` in `base.screen.ts` handles both platforms: it steers with short, slow swipes and treats the tab bar's top edge as the bottom of the screen.
- On iOS, any warning in a dev build puts an "Open debugger to view warnings." toast over the tab bar. It isn't in the accessibility tree, and a tap on it opens the debugger. `goToTab` in `base.screen.ts` taps the strip of the tab below it, so use that for every tab tap.
- On iOS, an element with a label needs `accessible` and a role (not `summary`) to appear in the tree as one element. Android doesn't need either.
- Some locators use `.first()` or `.last()` because the same label appears in more than one place, such as the Sessions quick actions and the tab bar. These could break if the layout changes.
