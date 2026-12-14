# Craps Roll Tracker: UI tests

End-to-end UI tests for the Craps Roll Tracker app, written with [Mobilewright](https://mobilewright.dev/docs/) (Playwright-based) and TypeScript. The tests run on an Android emulator.

## Prerequisites

| Tool | Version | Notes |
| --- | --- | --- |
| Node.js | 22.12+ | Mobilewright requires Node 22.12 or later. Developed on Node 26.15.0. |
| npm | Bundled with Node.js | Developed on npm 11.21.3. |
| Android SDK | Current | Needs the `emulator` and `adb` tools. Default path: `~/Library/Android/Sdk`. |
| Android emulator | API 35 | `Pixel_9_API_35` for automation. `Pixel_9_Pro_API_35` also works. |
| JDK | 17 | Needed to build the app with `npx expo run:android`. |

`Medium_Phone_API_35` is reserved for manual verification. Do not run these tests on it.

## Environment setup

1. Install the test dependencies from `package-lock.json`:

   ```sh
   cd test/mobilewright
   npm ci
   ```

2. Boot the Pixel emulator. Mobilewright only uses emulators that are already online, so start one first:

   ```sh
   ~/Library/Android/Sdk/emulator/emulator -avd Pixel_9_API_35 &
   adb shell getprop sys.boot_completed   # wait until this prints 1
   ```

   Start the emulator detached (for example with `nohup`). In testing, it exited when the shell that launched it closed.

3. Install the app on the emulator. Run this from the repository root, not from this folder. It builds the Expo dev build and starts Metro on port 8081:

   ```sh
   npx expo run:android -d Pixel_9_API_35
   ```

   Metro must stay running while the tests run. If you need it again, run `npm start` at the repository root.

4. Check the setup with a type check. This needs no emulator:

   ```sh
   npx tsc --noEmit
   ```

   It should finish with no output and exit code 0.

## Running the tests

All commands run from `test/mobilewright/`.

| Command | What it runs |
| --- | --- |
| `npm test` | Every spec in `tests/`. |
| `npx mobilewright test tests/basic-user-flow.spec.ts` | A single spec file. |
| `npx mobilewright test --grep @smoke` | Every test tagged `@smoke`. |
| `npx mobilewright test --grep-invert @critical` | Every test without the `@critical` tag. |

Each test clears the app's data before it starts, so tests don't depend on each other. To reset the app by hand:

```sh
adb -s emulator-5556 shell pm clear com.anonymous.crapsrolltracker
```

Mobilewright writes an HTML report to `mobilewright-report/`.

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
├── specs/
├── src/
│   ├── fixtures/
│   ├── pageobjects/
│   └── utils/
└── tests/
    └── data/
```

- **`specs/`**: test plans in Markdown. Each plan lists scenarios with priority, tags, steps and assertions. Generated tests follow these plans.
- **`src/fixtures/`**: the shared `test` and `expect` used by every spec. Import them from here, not from `@mobilewright/test`.
- **`src/pageobjects/`**: screen classes. `base.screen.ts` holds the shared base class and tab helper. Each app screen has its own `*.screen.ts` class that holds its locators and actions.
- **`src/utils/`**: helper functions with no test logic.
- **`tests/`**: spec files, named in kebab-case with a `.spec.ts` suffix.
- **`tests/data/`**: JSON test data. Each file is named for what it holds, so specs can share it.

Root files in this folder:

- **`AGENTS.md`**: rules for AI agents working in this folder. Covers the locator priority, screen class conventions, and the plan and test generation modes.
- **`mobilewright.config.ts`**: selects the Pixel emulator, the app's bundle ID and the HTML reporter.
- **`package.json`** and **`package-lock.json`**: dependencies and the `npm test` script. Use `npm ci` for a reproducible install.
- **`tsconfig.json`**: TypeScript settings for the spec files, source folder and config.

Generated and ignored by git: `node_modules/`, `mobilewright-report/` and `test-results/`.

## Known issues

- The emulator can go offline in the middle of a run. When that happens, Mobilewright fails with `failed to dump UI from device`. Check `adb devices` and rerun the spec.
- Only one spec exists so far.
- Some locators use `.first()` or `.last()` because the same label appears in more than one place, such as the Sessions quick actions and the tab bar. These could break if the layout changes.
