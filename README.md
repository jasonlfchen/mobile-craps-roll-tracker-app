# Craps Roll Tracker

> **Work in progress.** Features, the data model and the UI are still changing, and parts of the app may be incomplete or broken.

A mobile and web app for logging dice rolls and reviewing the results. You set up a session with a dice set (the top and front face of each die), log every roll, and the app works out where each die landed relative to that set and shows running stats.

## Maintenance harness

> The goal is trust. This harness should find the right work, make good changes, and prove both, so that we can be highly confident in what it pushes. Good means more than working: the code, the rules and the docs stay true to their purpose and to each other, and no longer than they need to be, while a person can still read them easily. It earns more freedom through measured results, not time. Every check has a clear purpose that no other check covers, and runs without a person wherever possible. People set the goals, the rules and the checks that judge the agents.

That is the mission from [PRINCIPLES.md](PRINCIPLES.md), which also holds the ten principles that bind every agent.

The repo includes a harness for looking after itself: four AI agents, run with [Hermes Agent](https://hermes-agent.nousresearch.com/docs), that find maintenance work such as security alerts, flaky tests and dependency updates, and take it through to a reviewed pull request. It is being switched on in phases, and only three read-only reports run on a schedule. The current phase is in [harness/README.md](harness/README.md).

![Diagram of the harness: an always-on primary machine schedules the work, Claude plans and builds, GPT-6.3 Astra reviews, a Mac runs the UI tests, and GitHub checks every change. The owner merges tier 1 changes and approves releases.](docs/images/harness-diagram.png)

_The finished design. Some of it isn't switched on yet, such as most of the schedule and automatic merges. The models shown are an example: each role's model is a local setting._

| Agent | What it does |
| --- | --- |
| Orchestrator | Triages and ranks the work, hands it out and checks the evidence. One per repo |
| Planner | Writes a plan for one work item. No code |
| Builder | Makes one fix on one branch, with proof |
| Reviewer | Reviews the diff without seeing the builder's reasoning, on a different model, preferably from another vendor |

- **Queue:** a public [project board](https://github.com/users/jasonlfchen/projects/1), with one issue per work item.
- **Phases:** propose only, then plan, then build and open pull requests, then merge low-risk changes automatically. The owner decides when to move to the next one.
- **Who merges:** the owner merges everything until the last phase. After that, only low-risk changes (tier 0) that pass every check can merge on their own. App code, production dependencies, workflows and releases always wait for the owner.
- **Enforcement:** the harness files guide the agents but don't stop them. What is enforced is GitHub's ruleset for `main`, recorded in `.github/rulesets/main.json`: changes go through a pull request, with `checks` and CodeQL passing. A change to `PRINCIPLES.md` or `.github/CODEOWNERS` also needs the owner's approval on GitHub, unless he opens the pull request himself. The copies of the principles in the `SOUL.md` files aren't locked.

To install the agents, see [harness/README.md](harness/README.md). Their rules are in [harness/AGENTS.md](harness/AGENTS.md), and the design and its revision history are in [docs/harness-architecture.html](docs/harness-architecture.html) (open it in a browser).

## Testing

- **Unit tests (Jest)**: sit next to the code they test. The craps logic is checked against exact values worked out by hand from the payout and minimum tables, under both standard and crapless rules; screens, hooks and model calls are tested with mocks and fake clients, with no network.
- **Property tests**: check rules that must hold for every session, such as caps, ordering, round trips and roll-order independence, over many seeded random sessions. A failure names the seed that caused it.
- **Statistical tests**: check detection and false-alarm rates, such as how often the Edge finder says that a bet held up on fair dice, on fixed seeds within loose fixed bounds.
- **Model evals**: score the Dice Coach recap and strategy ideas from a real model, with fixed checks first and then a judge that isn't calibrated against human scores yet (see [test/eval/README.md](test/eval/README.md)). Live runs are started only by hand, since they cost money; a dry run, which CI also does, checks the wiring for free.
- **End-to-end UI tests (Mobilewright)**: drive the real app through its main flows on an Android emulator and an iOS simulator. See [UI tests (Mobilewright)](#ui-tests-mobilewright).
- **UI comparison suite (WebdriverIO + Appium)**: some of the same scenarios written with WebdriverIO, to compare the two frameworks, on the same Android emulator and iOS simulator. Run by hand, not in CI. See [UI tests (WebdriverIO)](#ui-tests-webdriverio).
- **Security scanning**: CodeQL checks the app's TypeScript and the CI workflows on every pull request, on pushes to main that change more than docs, and weekly. A dependency audit in CI fails on high or critical npm advisories in the app's production dependencies (exceptions, with reasons, in `scripts/audit-allowlist.json`). Dependabot raises security alerts and weekly update PRs, and a gitleaks pre-commit hook blocks committed secrets.
- **CI**: every pull request and every push to main runs type checking, lint, the format check, the Jest suite and the harness's tests. The UI tests run nightly on Android and then on iOS, and on UI changes to main on Android only. Those changes need a local iOS run before they merge. If GitHub has no macOS runner free for the nightly, its iOS job is queued again, up to twice. A job is never queued again because a test failed, but within a CI run a failed UI test gets one retry, and the report marks it as flaky if it then passes.

`npm test` runs the unit, property and statistical tests in about 10 seconds.

## Features

- **Sessions**: create a session with a name, notes and a dice set. Set the dice by hand, or pick one of ten common setups from the Presets dropdown (Hardways, 3V, 2V, Crossed, Straight and Parallel 6s, All 7). The picker rejects impossible die orientations (same face twice, or opposite faces).
- **Choosing a session**: tap a session to preview its summary at the top of the Sessions tab. Double-tap it to open the Roll tab, or swipe it left to delete it.
- **Roll logging**: enter each roll with a six-face keypad, using die face artwork. Edit, delete or undo rolls from the roll history. Each roll shows its axis zone, pitch (P/S/X), double pitch and hard ways.
- **Stats**: summary tiles for roll count, SRR and BSR, coloured against the probable values. A running SRR chart, a dice influence section, tables for bet groups and hard ways, and a number distribution table that compares tossed and probable counts for each total with a 2 standard deviation range.
- **Collapsible sections**: tap a Stats section header to hide or show that section. The choice is remembered on the device.
- **Live updates**: the Sessions summary, Roll tab and Stats tab refresh as soon as a roll is added, edited or removed.
- **Dice Coach**: a tab that describes what stood out in the active session, in plain language, with no network needed. Tap **Get recap** for a short written summary from a model. Below it, the **Edge finder** tests every single bet on your own rolls and can ask a model for strategy ideas. See [Dice Coach](#dice-coach) and [Edge finder](#edge-finder).
- **Betting**: replays the active session's rolls through a named strategy from a starting bankroll and shows where the bankroll ends. See [Betting tab](#betting-tab).
- **Offline storage**: sessions and rolls are kept in a local SQLite database with versioned migrations. Display preferences are kept with `expo-sqlite`'s key-value store. No server stores any of it. The Dice Coach is the only feature that makes a network request, and only when you ask for a recap or for strategy ideas.

## Tech stack

- Expo SDK 58 and React Native 0.88 with React 19
- Expo Router (file-based routes in `src/app`, including the server routes in `src/app/api/`)
- `@anthropic-ai/sdk`, used only by the server routes and the evals
- `expo-sqlite`, `expo-image`, `@expo/ui` (the presets dropdown), `react-native-gesture-handler` (swipe to delete), `react-native-reanimated`, `react-native-svg`
- React Compiler and typed routes enabled
- TypeScript, ESLint (`expo lint`) and Jest (`jest-expo`)
- Mobilewright (Playwright-based) UI tests on an Android emulator and an iOS simulator, in `test/mobilewright/`
- WebdriverIO 10 and Appium 4 (UiAutomator2, XCUITest) comparison UI tests, in `test/wdio/`

## Getting started

```bash
npm install
npm start          # or: npm run web / npm run ios / npm run android
```

Once per clone, turn on the git hooks. The pre-commit hook blocks a commit if the working tree has unformatted files or a key is staged, using gitleaks and the rules in `.gitleaks.toml`. The pre-push hook blocks a push that needs a local iOS UI run and has no recorded pass; on `wip/` branches it only warns (see "Changes to main" in [AGENTS.md](AGENTS.md)):

```bash
brew install gitleaks
git config core.hooksPath .githooks
```

The app has run in Expo Go on Android (SDK 58), but not every feature has been tested there. A development build (`npx expo run:ios` or `npx expo run:android`) is the reliable way to run the whole app.

- **Web:** `npm run web`. `metro.config.js` sets the cross-origin isolation headers and `.wasm` asset support that `expo-sqlite` needs on the web.
- **Android:** requires the Android SDK with an emulator or device, and JDK 17. The first `npx expo run:android` generates the `android/` folder and takes several minutes.
- **iOS:** requires Xcode. `npx expo run:ios` generates the `ios/` folder.

`android/` and `ios/` are generated by Expo and gitignored. Configure native behaviour in `app.json` and config plugins rather than editing them by hand.

The app follows [semantic versioning](https://semver.org/) from 0.1.0; [CHANGELOG.md](CHANGELOG.md) lists the changes in each version. `npm run release -- patch|minor|major` prepares a version on a release branch (`--dry-run` previews it). Once its pull request is merged, `npm run release -- --tag-current` tags it on main, and pushing the tag creates the GitHub Release.

## Scripts

| Command | What it does |
| --- | --- |
| `npm test` | Run the Jest suite |
| `npm run lint` | Run ESLint through `expo lint` |
| `npm run format` | Format the TypeScript in `src/` and `test/` with Prettier. `npm run format:check` only checks it, as CI and the pre-commit hook do |
| `npx tsc --noEmit` | Typecheck |
| `npm run release -- patch\|minor\|major\|x.y.z` | Bump the version and move the changelog's Unreleased notes under it, committed on a new `release/vX.Y.Z` branch. After its pull request is merged, `--tag-current` tags the version on main. Never pushes. `--dry-run` previews either step |
| `npm run eval` | Scored eval of the Dice Coach recap (`RUN_EVAL=1`) or of the strategy ideas (`RUN_IDEAS_EVAL=1`). Does nothing on its own, because a live run calls the API. Live spend is capped at `EVAL_BUDGET_USD` (default $3). See [test/eval/README.md](test/eval/README.md) |
| `RUN_CALIBRATION=build\|score\|secondlook\|apply npm run eval` | Judge calibration against a person's scores. Makes no API calls. See [test/eval/README.md](test/eval/README.md#judge-calibration) |

The UI test commands run from `test/mobilewright/` or `test/wdio/`, not the root.

Four BoneTracker workbook sessions (July to October 2025) are in `src/domain/__fixtures__/bonetracker-sessions.ts`, and the Jest tests check the stats against them. In a dev build, the Sessions screen has a "Load sample sessions" button that adds the same four sessions to the app. The button does not appear in release builds.

## Dice Coach

The Dice Coach describes a session's rolls in plain language. Code decides what is worth mentioning, and a model only writes the summary.

### How it works

1. **Findings (on the device, no AI).** `src/domain/coach/findings.ts` compares each total, bet group and hard way with its expected count, and picks up to three that stand out. It needs at least 36 rolls, and a subject needs at least 5 expected rolls. A finding needs |z| of at least 2.5, stricter than the Stats screen's 2 standard deviations. Cold numbers are reported. A cold 7, or a bet group that is cold only because of its 7, is not. SRR and BSR are not findings: they are always sent as a separate `session` object, with a status of above, below or on-par, so the recap can quote both even when neither stands out.
2. **Plain-language lines (on the device).** `describe.ts` turns the findings into the lines the card shows before any recap is requested.
3. **Recap (on the server).** Tapping **Get recap** sends the findings and the session ratios, not the rolls, to `POST /api/dice-coach`. When the session has faces for every roll, the dice influence result is sent only if the face pairs are unusually spread (an influence signal, or a possible influence). The route validates the payload and rebuilds it from known fields, adds a plain reading for each ratio and for the dice entry from its status or label (for example, "more box-number rolls per seven than expected"), then calls the model with the system prompt in `prompt.ts`. The model quotes the reading instead of working out the direction itself. That prompt holds the rules: rolls are independent, never say a number is due, use only the numbers provided, and keep the answer to four sentences.

The model is `claude-haiku-5-5`. Its settings live in `src/domain/coach/config.ts`, which the route and the eval both read.

There is also a chat route, `POST /api/dice-coach-chat`, which answers questions about a session and betting strategies. No screen uses it.

### Setup

Locally, copy `.env.example` to `.env.local` and set `ANTHROPIC_API_KEY`. The file is gitignored. Expo's dev server loads it, and the route reads the key on the server only. Never give the key an `EXPO_PUBLIC_` prefix, because that bundles it into the app.

Without a key, the findings still show, and the route returns 503 `not-configured`.

For production, set `ANTHROPIC_API_KEY` as a secret in EAS environment variables. Expo Hosting does not read `.env` files.

### Limits

- **Payload version:** the route requires the `session` object (SRR and BSR). An app build from before that change gets a 400 until it is updated. The `dice` entry is optional, so builds without it still work.
- **Dice influence:** a chi-squared test on the 21 face pairs, with dice 1 and dice 2 treated alike. It shows whether the faces are spread evenly, not what caused it. Chat sessions do not send faces, so they never include it.
- **Rate limit:** 20 requests per minute per client address. It is held in memory, so each server instance counts separately. The real bound is the spend limit set in the Anthropic console.
- **Production origin (not set yet):** native builds send recap requests to the deployed server, so `app.json` needs the server URL in the `expo-router` plugin config as `origin`. The URL is not known yet.

### Evaluating the recap

`npm run eval` runs nine fixtures (five seeded, four from the BoneTracker sessions) several times and scores the results. A recap fails outright on a banned phrase, too many sentences, markdown, or a number that isn't in the prompt or the findings. Passing recaps are scored by a Claude judge on five weighted dimensions, and each score comes with a quote and a one-sentence reason. A judge accuracy score of 2 or lower is a wrong claim: the recap scores 0, because a wrong claim confuses users even when the rest reads well. The run passes if the mean is at least 4.0, the 5th percentile is at least 3.0, and failures (gate failures or wrong claims, each run counted once) are at most 2%.

Live runs call the API and cost money, so set `RUN_EVAL=1` to start one. A live run is capped at `EVAL_BUDGET_USD` (default $3): it refuses to start if its worst case is over the cap, and it stops before a call that would take spend past it. The judge isn't calibrated against a person's scores yet, so read its reasons before trusting a verdict. The commands and the calibration steps are in [test/eval/README.md](test/eval/README.md).

A first calibration on 30 recaps (Dec 19, 2026) [missed the target](test/eval/README.md#results-so-far).

### Edge finder

The Edge finder looks for bets or betting patterns that would have beaten the house on this player's own rolls. With fair dice none can: no bet, timing or pattern changes the house edge, because each roll is independent. The only real edge comes from dice that land differently from fair dice, such as fewer 7s. So the card measures that, and labels everything it shows honestly.

1. **Split the log.** The rolls are split in half. The first half suggests ideas, and the second half, which is held out, checks them. A pattern that shows up by chance in one half rarely shows up again in the other.
2. **Every single bet (on the device, no AI).** `src/domain/coach/edge/edge-table.ts` plays each bet on both halves: Place 4 to 10, hardways, Pass and Don't Pass, the field, Any 7, easy and hard hops by total, and the 21 exact-pair hops (only when every roll has faces). The one-roll bets are tested both on every roll and only while a point is on. Place bets and hardways work only while a point is on, as at a casino. Every bet and idea is played at a $25 table.
3. **The bar.** A bet is **Held up** only if it was ahead on the first half and its held-out result clears a one-sided z bar of p < 0.05 divided by the number of things tested (Bonferroni: every bet in the table, plus three slots for model ideas). Anything else is **Matched chance**. On seeded fair dice, at most about 5% of sessions show any bet that held up. Dice that throw about a third fewer 7s are caught on Place 6 or 8 in most 6000-roll sessions.
4. **Between 7s.** `patterns.ts` counts how often each total except 7, its easy and hard ways, the pairs 6 or 8, 5 or 9 and 4 or 10, and the bet groups without a 7 came up in each stretch of rolls that ends in a 7, the first one from the start of the log. Once there is a 7, the card shows 6 or 8 and up to two others, those furthest from fair, each next to the fair value. For example, fair dice throw a 6 or 8 before the next 7 in 62.5% of stretches, about 1.67 times per stretch.
5. **Strategy ideas (on the server).** **Find strategy ideas** sends first-half stats only to `POST /api/strategy-ideas`: the 7 rate, the between-7s counts of each Place number and of up to eight others furthest from fair (pairs are left out), up to twelve bets (the seven best by first-half edge and, of the rest, the five that made the most money on a first-half $2,000 replay, each with its profit and whether it busted), the best press style of up to six pressed bets with each one's first-half profit next to the same bet flat, and the dice influence label when it is not random. It never sends rolls, held-out results or verdicts. Haiku 5.5 proposes up to three strategies in the same JSON format the chat uses, through one strict tool, and is asked to favour what made money, not only the best edge per dollar, and to decide for every Place or hardway bet whether to press it, half press it, regress it or leave it flat. Code checks each idea: it must parse as a valid strategy at the table minimum, use exact-pair hops only when faces are known, and quote no number missing from the stats and no banned phrase. Ideas that fail go back once as an error for a repair. The device parses the ideas again, then plays each on both halves under the same bar. Each idea's house edge on fair dice is exact: each bet's closed-form edge, weighed by the action it gets on a fixed fair sample.
6. **Profit.** Each idea is replayed from a $2,000 bankroll on the whole session, and from a fresh $2,000 on the held-out half. The card shows where each ends and the profit, or the roll it busted on. Ideas are ordered by held-out profit, because the model never saw those rolls, and the top one is tagged **Most profit** only if it made money there. Each idea also shows a Bets line written from the strategy itself, so a model's name for an idea cannot hide what it bets.
7. **Pressing.** `press-variants.ts` replays each Place number, each hardway, and the 6 and 8, Inside and Across groups on $2,000, flat and pressed. The styles are: full press once or twice (double after a win), half press twice (add half, in the number's units: $30 on the 6 goes to $42, then $60), and for Place bets a regression (start at double the minimum, drop to the minimum after the first win, then press once). After the presses the next win collects and the bet drops back to its base, and a 7 starts it over. Groups press as one count, except in a regression, where each number keeps its own. The card's **Pressing on your rolls** list shows the best style of the five bets that made the most on the first half, then where each ended on the held-out half and what pressing added or cost there against the same bet flat. Ranking by the held-out half would just pick whichever of the 48 variants was luckiest on the rolls that judge it. Pressing changes how much is bet, not the house edge: on seeded fair dice the best first-half press does not keep beating flat on the held-out half, while on dice that throw fewer 7s pressing the 6 and 8 beats flat in most sessions.

Limits:

- **Minimum rolls:** 360, so each half has 180, the dice influence minimum. Below that the card says how many more rolls are needed.
- **Past rolls only:** a bet that held up describes rolls already thrown. It is not a promise about the next session. The card says so, and says that gambling can cost money.
- **Cost on the device:** the edge table and the press variants are rebuilt when the rolls change. Each takes about 150 ms for 3000 rolls in Node, and longer on a phone.
- **Rate limit:** 10 requests per minute per client address, held in memory like the recap's. Each request makes at most two model calls.
- **Evals:** `test/eval/README.md` has an opt-in calibration run on fresh dice (free) and a live strategy-ideas eval with an Opus judge (costs money). Every idea is also checked by code before it is shown.

## Betting tab

The Betting tab replays the active session's recorded rolls through one of seven named strategies, from a starting bankroll you choose, and shows where the bankroll ends. It is a replay of rolls you have already recorded. It does not predict future rolls, and it is not advice on what to bet.

Two of the strategies are press strategies on Place bets. (The strategy format also allows half presses, pressed hardways and regression, which the Edge finder and the chat use.) A win doubles the bet on that number, up to two presses. The third win collects it and drops the bet back to the table minimum, and a 7 takes the whole board. The **Power press on 5, 6, 8 and 9** presses each number on its own. The **Uptown press on 6, 8, 9 and 10** shares one count across the four numbers, so a win on any of them counts toward the same cycle, and the third win drops all four back. The board has to be bought before the first win, and that cost is real: about $110 on a $25 table for the uptown press. A 7 before the collecting win loses the pressed profit and the buy-in.

- **Setup:** table minimum (a preset or any whole dollar amount up to $1,000), starting bankroll and strategy. Each session keeps its own setup, so a $25 table and a $15 table can sit side by side.
- **Result:** ending bankroll, net, lowest point, rolls bet, total wagered, the roll that busted the bankroll (if any), and a chart of the bankroll after each roll.
- **Assumptions:** the replay starts at a come-out roll. Payouts round down to whole dollars, as at a casino. A line bet still open after the last roll is neither won nor lost. Play stops when the bankroll reaches zero, and the bankroll never shows below zero.

The engine is `src/domain/bets/bankroll.ts` (built on `simulate.ts`). The setup rules are in `src/domain/bets/setup.ts`, and the same table-minimum limits are used by the Dice Coach chat.

## UI tests (Mobilewright)

End-to-end tests drive the real app on an Android emulator or an iOS simulator with [Mobilewright](https://mobilewright.dev/docs/). They live in `test/mobilewright/`, which is a separate package with its own `package.json` and `node_modules`. CI runs them on Android, then on iOS (nightly and on demand), and on Android only for UI changes to main.

Before you run them:

- Node 22.12 or later, and the Android SDK with `emulator` and `adb`.
- An emulator (AVD) named in `ANDROID_AVD_NAME`, for example `export ANDROID_AVD_NAME="Pixel_9_API_35"`. The tests clear the app's data on that emulator, so use one you don't use by hand.
- The app installed on it: `npx expo run:android -d "$ANDROID_AVD_NAME"` from the repo root.
- For iOS: Xcode with an iOS simulator runtime, and a simulator kept for the tests, with its UDID in `IOS_SIMULATOR_NAME`. Put the UDID of the simulator you use by hand in `IOS_MANUAL_NAME`; the tests refuse to run on it. Install the app with `npx expo run:ios --no-bundler --device "$IOS_SIMULATOR_NAME"` from the repo root.
- Metro running on 8081 (`npm start` at the repo root), on both platforms. These scripts don't start it.

To run them, from `test/mobilewright/`:

```bash
npm ci                                              # install the test dependencies
npm run test:android                                # boot the emulator fresh if needed, run every spec, shut it down
npm run test:ios                                    # boot the simulator if needed, clear the app's data, run every spec
npm run test:ios:record                             # run the tests a clean commit needs on iOS and record the pass for the pull request
npm run test:ios:record -- --list                   # print those tests, the reasons and the Android command, without running them
npm run test:ios:ci-sim                             # test:ios on the CI-like simulator in IOS_CI_SIMULATOR_NAME
npm test                                            # run every spec on an emulator that is already online
npx mobilewright test tests/stats.spec.ts           # run one spec file
npx mobilewright test --grep @smoke                 # run only tests tagged @smoke
```

`specs/` holds the human-readable test plans that the specs follow. `tests/sample-sessions.spec.ts` needs a development build, because the "Load sample sessions (dev only)" button only renders in dev builds.

The full setup (including creating the iOS test simulator), tags and known issues are in [test/mobilewright/README.md](test/mobilewright/README.md).

## UI tests (WebdriverIO)

A comparison suite: some of the same numbered scenarios as the Mobilewright suite, written with [WebdriverIO](https://webdriver.io/) and Appium, to compare the two frameworks on this app. It lives in `test/wdio/`, a separate package with its own `package.json` and `node_modules`. It is not in CI. Never run it at the same time as the Mobilewright suite, since both use the same devices.

Before you run them:

- The test devices: an emulator named in `ANDROID_AVD_NAME` and a simulator whose UDID is in `IOS_SIMULATOR_NAME`. The tests clear the app's data on them, so use ones you don't use by hand.
- The development build installed on each: `npx expo run:android -d "$ANDROID_AVD_NAME"` or `npx expo run:ios --no-bundler --device "$IOS_SIMULATOR_NAME"` from the repo root.
- You don't need to start Metro. The `test:*` scripts use the Metro already running on 8081, or start their own and stop it afterwards.

To run them, from `test/wdio/`:

```bash
npm install                                                         # install WebdriverIO, Appium 4 and its drivers
npm run test:android                                                # boot the emulator fresh if needed, clear the app's data, run every spec, shut it down
npm run test:ios                                                    # boot the simulator if needed, clear the app's data, run every spec
npm run test:android -- --spec test/specs/basic-user-flow.e2e.ts    # run one spec file
npm run test:android -- --jasmineOpts.grep=@smoke                   # run only tests tagged @smoke
```

Ported so far: Basic user flow 1.1. The full setup and the list of ported scenarios are in [test/wdio/README.md](test/wdio/README.md).

## What runs on a schedule

| What | When | Where |
| --- | --- | --- |
| UI tests, Android then iOS | Every night, 04:23 UTC | GitHub Actions |
| CodeQL scan | Monday, 10:00 UTC | GitHub Actions |
| Dependabot update pull requests | Weekly | GitHub |
| Harness security check (`craps-security-check`) | Monday and Thursday, 11:00 | The orchestrator's Mac, in its own time zone |
| Harness flake report (`craps-flake-report`) | Friday, 11:00 | The orchestrator's Mac, in its own time zone |
| Harness weekly digest (`craps-weekly-digest`) | Sunday, 11:00 | The orchestrator's Mac, in its own time zone |

GitHub can start scheduled runs hours late. The three harness jobs only read and report (setup is in [harness/README.md](harness/README.md)), the loops that are still off are in [harness/scheduled-runs.md](harness/scheduled-runs.md), and the live model eval has no schedule.

## Project layout

```
src/
  app/          Routes only: tabs (sessions, roll, stats, betting, dice-coach), new-session, root layout, api/ (server routes)
  screens/      One screen per route, with the parts only that screen uses (betting/ setup and chart, dice-coach/ recap and Edge finder cards)
  components/   dice/ (die faces, keypad, pickers), stats/ (running SRR chart, number distribution), ui/ (shared)
  hooks/        Data and UI hooks (sessions, analysis, DB queries, collapsed sections, betting setup, recap and ideas requests)
  providers/    Active-session provider
  domain/       Pure dice, dice-set, presets, roll and stats logic (no React)
  domain/bets/  Betting engine: strategies, bet simulator, bankroll replay and setup rules (no React)
  domain/coach/ Dice Coach findings, prompt, payload validation, chat tools, and edge/ (Edge finder: patterns, edge table, ideas) (no React)
  db/           SQLite migrations, repositories and change notifications
  theme/        Colour and spacing tokens
  testUtils/    Shared test helpers
  __mocks__/    Jest mocks for third-party libraries
docs/           Reference tables (bet minimums, craps payouts), the release steps and the harness architecture page (docs/local/ is ignored)
PRINCIPLES.md   The mission and ten principles that bind every agent
harness/        Maintenance harness: the orchestrator's rules, and the agent profiles in profiles/
scripts/        Release, dependency audit, local iOS run and iOS retry scripts
.githooks/      Pre-commit and pre-push hooks
.github/        CI workflows, Dependabot config and a record of the ruleset for main
test/
  eval/         Scored evals for the Dice Coach recap and strategy ideas (run with npm run eval), their gates, judges, calibration and spend cap
  mobilewright/ Mobilewright UI tests (own package): specs, page objects, test data
  scripts/      Device boot and Metro scripts shared by the UI suites
  wdio/         WebdriverIO + Appium comparison suite (own package), run by hand
```

Tests sit beside the code they cover (`*.test.ts` and `*.test.tsx`).

## License

MIT. See [LICENSE](LICENSE).
