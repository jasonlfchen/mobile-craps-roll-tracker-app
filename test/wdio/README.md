# UI tests (WebdriverIO + Appium)

A comparison suite for [`../mobilewright`](../mobilewright/README.md): some of the same numbered
scenarios, written with [WebdriverIO 10](https://webdriver.io) and Appium 4, on the same Android
emulator and iOS simulator. Mobilewright is the main UI suite; this one is not run in CI. Rules for
agents are in [AGENTS.md](AGENTS.md).

## Setup

1. Set the test devices in your shell, as for Mobilewright:
   - `ANDROID_AVD_NAME`: the Android emulator (AVD name) to test on.
   - `IOS_SIMULATOR_NAME`: the UDID of the iOS simulator to test on.
   - `IOS_MANUAL_NAME` (optional): the UDID of a simulator you test on by hand. The config refuses to
     run if it equals `IOS_SIMULATOR_NAME`.
2. Install the packages here: `npm install`. Appium and its drivers (UiAutomator2 10.x, XCUITest 13.x,
   the Appium 4 majors) come from `package.json`. Appium 4 needs Node 22.22+, 24.15+ or 26+.
3. Install the app on the device, from the repo root:
   `npx expo run:android -d "$ANDROID_AVD_NAME"` or
   `npx expo run:ios --no-bundler --device "$IOS_SIMULATOR_NAME"`. You don't need to start Metro:
   `test:android` and `test:ios` start it if nothing is running on 8081.

## Running

| Command | What it does |
| --- | --- |
| `npm run test:android` | Boots `ANDROID_AVD_NAME` fresh if it isn't running, waits for it to settle, and clears the app's data (`../scripts/run-android.sh`, shared with Mobilewright), stops Mobilewright's on-device agent if it is still running (`scripts/stop-mobilewright-agent.sh`), then runs all specs on it with Metro (`../scripts/with-metro.sh`: uses the Metro already on 8081, or starts one and stops it afterwards), then shuts the emulator down so the next run starts on a restarted one. The normal way to run the suite. |
| `npm run test:ios` | The same on the simulator in `IOS_SIMULATOR_NAME` (`../scripts/boot-simulator.sh`). |
| `npm run test:ios:ci-sim` | `test:ios` on the CI-like simulator in `IOS_CI_SIMULATOR_NAME`. |
| `npm run wdio:android` / `npm run wdio:ios` | All specs, without the boot or Metro step. Stops before opening the app if Metro isn't running. |
| `npm run test:android -- --spec test/specs/basic-user-flow.e2e.ts` | One spec |
| `npm run test:android -- --jasmineOpts.grep=@smoke` | Tests tagged `@smoke` |
| `npm run typecheck` | Type-check the specs, page objects and config |

Mobilewright's Android agent holds UiAutomation for up to 30 idle minutes after a Mobilewright run, which makes
Appium fail with `UiAutomation not connected`. `test:android` stops it first; with `wdio:android`, run
`bash scripts/stop-mobilewright-agent.sh` yourself.

Each test clears the app's data first. Appium starts and stops with the run. Its log goes to `logs/`,
and Allure results to `allure-results/`. The first iOS run on a simulator builds WebDriverAgent, which
takes a few minutes.

## Ported scenarios

| Plan | Scenario | Spec |
| --- | --- | --- |
| `basic-user-flow.md` | 1.1 Create a session and move between Sessions, Roll and Stats | `basic-user-flow.e2e.ts` |
