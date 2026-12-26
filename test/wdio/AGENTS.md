# AGENTS.md: UI tests (WebdriverIO + Appium)

This folder is a comparison suite for `../mobilewright/`: the same numbered scenarios, written with
WebdriverIO 10 and Appium, to compare the two frameworks on this app. Mobilewright stays the main UI
suite. This one is not in CI and not part of the Definition of done. It is a separate package with its
own `package.json`, `tsconfig.json` and `node_modules`. The root `AGENTS.md` (Expo/React Native app
rules) still applies; this file only adds rules for this folder.

## Scope

- Work from `test/wdio/`. Run installs and tests here, not at the repo root.
- Do not change app source from this folder. The only exception is adding a `testID` to one element
  after the user approves (see Locator priority).
- Plans come from `../mobilewright/specs/*.md`. This folder has no planner mode and no `specs/` folder.
  Explore the app with the mobile-mcp server, as for Mobilewright.

## Commands

```bash
npm install                 # WebdriverIO, Appium 3 and its drivers (this folder only)
npm run test:android        # fresh boot + clear app data, stop Mobilewright's agent, all specs on ANDROID_AVD_NAME, shut it down (both start Metro if needed)
npm run test:ios            # boot + clear app data, then all specs on IOS_SIMULATOR_NAME (WDIO_PLATFORM=ios)
npm run test:ios:ci-sim     # test:ios on the CI-like simulator in IOS_CI_SIMULATOR_NAME
npm run wdio:android        # all specs, no boot or Metro step (both already up); wdio:ios likewise
npm run test:android -- --spec test/specs/basic-user-flow.e2e.ts   # one spec
npm run test:android -- --jasmineOpts.grep=@smoke                  # by tag (matches the test title)
npm run typecheck           # tsc on the specs, page objects and config
```

- `@wdio/appium-service` starts Appium from `node_modules` for each run, on port 4723. Its log goes to
  `logs/`, the Allure results to `allure-results/` (both gitignored).
- The app must be installed on the device first. The `before` hook in `wdio.conf.ts` checks it and stops
  with the command to fix it. To install the app, from the repo root:
  `npx expo run:android -d "$ANDROID_AVD_NAME"` or
  `npx expo run:ios --no-bundler --device "$IOS_SIMULATOR_NAME"`.
- Metro must be serving the app on 8081. `test:android` and `test:ios` run the specs through
  `../scripts/with-metro.sh`: it uses a Metro already running on 8081, or, when 8081 is free, starts its
  own and stops only that one afterwards. `wdio:*` don't start Metro; the `onPrepare` hook stops the run
  before the app opens when Metro is down.
- The boot scripts in `../scripts/` are shared with `test/mobilewright/`: change them for both suites.
- After a Mobilewright run on Android, its on-device agent (`app_process … com.mobilenext.mobilecli.DeviceServer`)
  keeps UiAutomation for up to 30 minutes, and Appium fails with `UiAutomation not connected`.
  `npm run test:android` runs `scripts/stop-mobilewright-agent.sh` after the boot script to stop it on the
  test emulator (it does nothing if the agent isn't running). `wdio:android` skips that step.
- Run `npx wdio` through the npm scripts. Run directly, it skips `WDIO_PLATFORM=ios` and targets Android.
- The first iOS session on a simulator builds WebDriverAgent, which takes a few minutes.

## Targets and devices

- Android by default. `WDIO_PLATFORM=ios` (set by `npm run test:ios` and `wdio:ios`) targets iOS;
  `test/utils/platform.ts` reads it for the config and page objects.
- The emulator under test is the AVD in `ANDROID_AVD_NAME`, and the simulator under test is the one whose
  UDID is in `IOS_SIMULATOR_NAME`. The config refuses to run without them. Never run, clear or wipe any
  other emulator (on the owner's machine, `Medium_Phone_API_35` is for manual testing), and never boot,
  install on, clear or erase any other simulator. `IOS_MANUAL_NAME` holds the owner's manual-testing
  simulator: the config refuses to run if it matches `IOS_SIMULATOR_NAME`.
- "Clean state" means clearing the app's data: `launchClean()` in `test/utils/app.ts` (Appium's
  `mobile: clearApp`, then on iOS it recreates the app's standard folders, without which the debug app
  opens on a red error screen). `npm run test:android` runs through `../scripts/run-android.sh`: it
  cold-boots the `ANDROID_AVD_NAME` emulator (`-no-snapshot`: a fresh Android start, app and data kept) and
  shuts it down after the specs; that is allowed. Never wipe a device (e.g. `emulator -avd <name>
  -wipe-data`), cold-boot any other device, or `xcrun simctl erase` a simulator without the user's explicit
  permission, even in auto mode. `noReset` in the config keeps Appium from reinstalling or resetting the app.
- Never restart someone else's Metro on 8081. If none is running, start your own and stop only that one.
- Never run this suite and the Mobilewright suite at the same time, and never Android and iOS at the
  same time: they share the devices.
- Bundle/package IDs come from the root `app.json`:
  - Android: `com.anonymous.crapsrolltracker`
  - iOS: `com.anonymous.craps-roll-tracker`

## Folder structure

All paths are relative to this folder.

- `wdio.conf.ts` — capabilities per platform, the Appium service, the Metro check (`onPrepare`) and app check (`before`)
- `test/specs/` — specs, `*.e2e.ts`, one per screen or flow, named like the Mobilewright spec they mirror
  (`basic-user-flow.e2e.ts`)
- `test/pageobjects/` — page classes, `*.page.ts`, one per screen. The base class is `page.ts`.
- `test/utils/` — pure helpers, no test logic (`platform.ts`, `app.ts`)
- `test/data/` — JSON test data, named for what it holds (`session.json`), not for the spec using it

## WebdriverIO v10

- Docs: https://webdriver.io/llms.txt — fetch the relevant page as Markdown (append `.md`) before using an
  API you are not sure about. Do not use APIs from WebdriverIO v8 or older.
- Tests are async: always `await` commands. Never use the removed sync mode.
- Rely on auto-waiting and `expect-webdriverio` matchers (`await expect(el).toBeDisplayed()`,
  `toBeEnabled()`, `toBeDisabled()`) instead of `browser.pause()` or sleeps. Wait for a state with
  `waitForDisplayed()` or `driver.waitUntil()`, never for a fixed time.
- Selectors are strict: `$()` fails when more than one element matches. Use `$$(selector)[0]` only when the
  first match is the one meant, and say why in a comment.
- Press elements with `click()`, not the mobile `tap()`. On iOS, element `tap()` taps the element's
  top-left corner, which can hit the element beside it (tapping the Roll quick action opened New).
  `click()` taps the centre on both platforms but does not scroll, so scroll first where the element can
  be off screen (see `NewSessionPage.scrollToId`).
- To drive the app from the shell, follow `.agents/skills/wdio-session/SKILL.md`. Start Appium first
  (`npx appium`; the session does not start the Appium service), then
  `npx wdio session open ./wdio.conf.ts 0` with the same environment variables as a run. Close the session
  and stop that Appium when done.

## Test generation

Take a scenario from `../mobilewright/specs/*.md` by its number and write the WebdriverIO version.

- Title the test with the scenario's number and the Mobilewright test's wording, then its tags and
  priority: `it('1.1 create a session and move between Sessions, Roll and Stats @smoke @critical P0', …)`.
  Jasmine has no tag option, so the tags live in the title and `--jasmineOpts.grep=@smoke` selects them.
- Put a comment under the imports naming the plan and the Mobilewright spec it mirrors.
- Import page objects from `test/pageobjects/` and data from `test/data/*.json`. No inline test data.
- One feature area per `describe`. Start each test from a clean state (`launchClean()` in `beforeEach`).
- Use short comments to separate the steps of a long test, in the place of Mobilewright's `test.step`.
- No function declarations in `test/specs/**/*.e2e.ts`: no `function` statements and no named arrow
  functions. Helpers go in page objects or `test/utils/`. The only functions allowed in a spec are the
  inline callbacks passed to `describe`, `it` and hooks.

## Locator priority (STRICT — do not deviate)

React Native's `accessibilityLabel`, and a pressable's text, become content-desc on Android and the
accessibility id on iOS. Plain text has no accessibility id: it is in `text` on Android and in `label` on
iOS.

1. Accessibility id: `$('~Start session')`.
2. `testID`. If no accessibility id or text works, stop and ask the user. With approval, add a `testID`
   to that one element in the app source; make no other app change.
3. Visible text, only for genuinely static UI text: `this.text('No active session')` in `Page`, which
   builds a UiSelector `text(...)` on Android and a visible static-text predicate on iOS.
4. XPath and iOS class chains are forbidden. A platform-specific UiSelector or iOS predicate is allowed
   only with a comment saying why (for example, the iOS name field, whose caption shares its label).

If nothing in this list resolves uniquely, stop and ask rather than falling back to XPath.

## Page object contract

- One class per screen, extending `Page` (`test/pageobjects/page.ts`).
- Locators are getters (`public get newButton() { return $('~New'); }`) or methods for parameterised
  ones (`faceButton(side, kind, value)`).
- Action methods return `Promise<void>` or the next page object.
- No `expect()` calls inside page objects — assertions belong in tests.
- No business logic in tests — put it in page objects or helpers.
- Platform differences live in page objects, each with a comment saying what differs and why. Keep in
  step with the Mobilewright screen class for the same screen: when one needs a workaround (a lost tap, a
  scroll), check whether the other does.
- After changing a function in a page object, rerun every spec that uses it as regression testing, on
  Android, then iOS. Find the specs with grep, and rerun after the last edit, not an earlier one.

## When you (the agent) are unsure

- Ask a clarifying question before generating code.
- Prefer a smaller, focused change over a big refactor.
- Generation may create the spec, its page objects and its test data for the scenario being ported. Ask
  before creating any other file.
