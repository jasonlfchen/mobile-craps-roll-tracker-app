# Craps Roll Tracker: UI tests

End-to-end UI tests for the Craps Roll Tracker app, written with [Mobilewright](https://mobilewright.dev/docs/) (Playwright-based) and TypeScript. The tests run on an Android emulator that you choose.

## Prerequisites

| Tool | Version | Notes |
| --- | --- | --- |
| Node.js | 22.12+ | Mobilewright requires Node 22.12 or later. Developed on Node 26.15.0. |
| npm | Bundled with Node.js | Developed on npm 11.21.3. |
| Android SDK | Current | Needs the `emulator` and `adb` tools. Found through `ANDROID_HOME`, or at `~/Library/Android/Sdk` or `~/Android/Sdk`. |
| Android emulator (AVD) | API 35 | Any AVD you create in Android Studio. Pixel 9 images work well. |
| JDK | 17 | Needed to build the app with `npx expo run:android`. |

Use an emulator that you don't use for manual testing. The tests clear the app's data on the emulator you select.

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
| `npm run test:android` | Boots `ANDROID_AVD_NAME` in a clean state if it isn't running (`scripts/boot-emulator.sh`), then runs every spec. The emulator stays up afterwards. This is the normal way to run the tests. |
| `npm run test:android -- --grep @smoke` | The same, for tests tagged `@smoke`. Arguments after `--` go to `mobilewright test`. |
| `npm test` | Runs every spec on an emulator that is already online. It doesn't start one or clear the app's data. |
| `npx mobilewright test tests/basic-user-flow.spec.ts` | A single spec file. |
| `npx mobilewright test --grep-invert @critical` | Every test without the `@critical` tag. |

`tests/sample-sessions.spec.ts` needs a dev build, because it presses the "Load sample sessions (dev only)" button on the Sessions screen. That button is only rendered in `__DEV__` builds. It loads the four BoneTracker sessions, and the spec checks each one's roll count, SRR and BSR against `tests/data/bonetracker-sessions.json`. Seeding takes several seconds on the emulator, so the spec waits up to 60 s for the result alert.

Each test also clears the app's data before it starts, so tests don't depend on each other. Before every test, the `preflight` fixture in `src/fixtures/base.ts` checks that the app is installed and Metro is running. If either check fails, the test stops with the command that fixes it. Mobilewright writes an HTML report to `mobilewright-report/`.

### Adding another script

The boot script only boots and clears. To run tests in another way, chain it in `package.json` the same way:

```json
"test:smoke": "bash scripts/boot-emulator.sh && mobilewright test --grep @smoke"
```

To reset the app by hand, use the serial that `adb devices` shows for your emulator:

```sh
adb -s <serial> shell pm clear com.anonymous.crapsrolltracker
```

### Tags

Tags are set on each test. Mobilewright has no suites block, so you filter with `--grep`.

| Tag | Meaning |
| --- | --- |
| `@smoke` | Fast core path. Run on every change. |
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

- **`scripts/`**: `boot-emulator.sh`, which runs before `mobilewright test` in `npm run test:android`. It boots the emulator named in `ANDROID_AVD_NAME` in a clean state and clears the app's data. It doesn't run tests.
- **`specs/`**: test plans in Markdown. Each plan lists scenarios with priority, tags, steps and assertions. Generated tests follow these plans.
- **`src/fixtures/`**: the shared `test` and `expect` used by every spec. Import them from here, not from `@mobilewright/test`.
- **`src/pageobjects/`**: screen classes. `base.screen.ts` holds the shared base class and tab helper. Each app screen has its own `*.screen.ts` class that holds its locators and actions.
- **`src/utils/`**: helper functions with no test logic.
- **`tests/`**: spec files, named in kebab-case with a `.spec.ts` suffix.
- **`tests/data/`**: JSON test data. Each file is named for what it holds, so specs can share it.

Root files in this folder:

- **`AGENTS.md`**: rules for AI agents working in this folder. Covers the locator priority, screen class conventions, and the plan and test generation modes.
- **`mobilewright.config.ts`**: selects the emulator named in `ANDROID_AVD_NAME`, reads the app's package id from the root `app.json`, and sets the HTML reporter.
- **`package.json`** and **`package-lock.json`**: dependencies, plus the `test` and `test:android` scripts. Use `npm ci` for a reproducible install.
- **`tsconfig.json`**: TypeScript settings for the spec files, source folder and config.

Generated and ignored by git: `node_modules/`, `mobilewright-report/` and `test-results/`.

## Known issues

- `npm run test:android` never starts a second copy of an emulator that is already running. It waits for adb to see the running one, and restarts the adb server once if needed. If adb still can't see it, the script exits and asks you to quit that emulator window and rerun.
- The emulator's adb serial can change while it restarts (`emulator-5554` and `emulator-5556` take turns). The script waits for the serial to hold still before the tests start.
- Mobilewright's `mobilecli` daemon caches device serials. If it's still running from before an emulator restart, tests can fail with `adb: device 'emulator-5556' not found`. Stop it with `pkill -f mobilecli` and rerun. It restarts on demand.
- The Stats sections spec (`tests/stats.spec.ts`) collapses and expands all five sections in one pass and takes about a minute. Its tests set a longer timeout, because the default 30 s is too short for that many device round trips.
- Some locators use `.first()` or `.last()` because the same label appears in more than one place, such as the Sessions quick actions and the tab bar. These could break if the layout changes.
