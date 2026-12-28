This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
npm test                    # the Jest suite: unit, property and statistical tests
npm run format:check        # Prettier check (npm run format to fix)
RUN_EVAL=1 EVAL_DRY=1 npm run eval  # model eval wiring only, no API calls
```

Before declaring any task done, meet the Definition of done under Testing.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Testing

Four layers, each with its own place and command.

CI (`.github/workflows/`) runs the Definition of done and the eval dry runs on every push and pull request. It runs the Mobilewright suite nightly and on demand, on an Android emulator, then on an iOS simulator (even if Android fails). UI changes to main run it on Android only; iOS is run locally before they merge (see "Changes to main"). CI never runs the live eval. A green CI does not replace running the checks yourself before you commit.

Security scanning: checks also runs `node scripts/audit-gate.mjs`, which fails on a high or critical npm advisory in production dependencies unless `scripts/audit-allowlist.json` lists it. `codeql.yml` runs CodeQL on the app and the workflows, Dependabot raises alerts and weekly update PRs (`.github/dependabot.yml`), and the pre-commit hook runs gitleaks. Never add an allowlist entry, dismiss a CodeQL or Dependabot alert, or move a runtime package to `devDependencies` to quiet the audit without the user's OK; give the reason the app isn't affected.

### Definition of done

Before calling a task done, all four must pass:
`npx tsc --noEmit`, `npx expo lint`, `npm run format:check` and `npm test` (the whole Jest suite, about 10 s).
Report a failure with its output; never weaken or skip a test to get it green.

### 1. Unit tests (Jest, `npm test`)

- Put tests next to the code: `foo.ts` → `foo.test.ts`, components → `foo.test.tsx`. The `jest-expo` preset and the `@/` alias are set in `package.json`.
- Name each test after the rule it checks ("a Place 4 at or above the auto-buy threshold is judged as a Buy"), not after the function.
- Domain logic (`src/domain/`) is pure and gets exact expected values. Work them out by hand or take them from `docs/craps-payouts.md` and `docs/bet-minimums.md`, never from the code under test. Use `toBeCloseTo` only where floating point demands it.
- Craps logic reads totals and outcomes from a `TableRules` object (`src/domain/bets/rules.ts`). Test the standard rules and at least one other set (such as crapless), and never hard-code totals in the code under test.
- Components: render with `renderElement` / `renderHook` and find nodes with `byLabel` from `src/testUtils`. Native modules are mocked in `src/__mocks__/`; add a mock there instead of in a test.
- Model calls (recap, chat, strategy ideas) are tested with fake clients and no network: check request shape, prompt caching, repair turns, refusals and parsing.
- Domain code never imports from `src/screens/` or `src/app/`, in tests either. Put a test that needs both on the screen side.

### 2. Seeded random tests

- All randomness is seeded: use `mulberry32` (`src/domain/bets/random.ts`) and never `Math.random` in a test. Generate sessions with `randomFacedRolls`, `toRollInputs` and `toSimRolls` from `src/testUtils/random-sessions.ts`, or with the dice fixtures in `src/domain/coach/edge/__fixtures__/`.
- **Property tests** go in `*.property.test.ts`. They check rules that must hold for every session (caps, ordering, round trips, roll-order independence, one half never seeing the other) over many seeds with `forSeeds`, which names the failing seed. Vary size, table minimum, dice bias and with/without faces from the seed.
- **Check that the branch under test is reached.** When a property is about a rare branch (a held-up bet, a log with no 7), count how often the random sessions reach it and assert the count is above zero. If random data can't reach it, say so in a comment and name the example test that covers it.
- **Don't recompute the expected value with the function under test.** Assert `Math.floor(n / 2)`, not `splitPoint(n)`. When rule-level cases are rare in random sessions, also test the rule function directly on generated inputs, edge values included.
- **Mutation check:** after writing a property, break the code it guards on purpose (flip a sort, drop a condition, shift a slice) and confirm a test fails with its seed. Revert at once.
- **Statistical tests** (false-alarm rates, detection rates) use fixed seeds and loose fixed bounds, such as "fair dice flag at most 3 of 30 sessions". They are not exact checks.
- **Keep them fast.** Build expensive results once per seed and share them across tests. Tune seed counts so the whole suite stays around 10 s, and comment the count when you cut it.

### 3. Model eval (`test/eval/`, `npm run eval`)

- It is not part of `npm test` and does nothing without `RUN_EVAL=1` (the recap eval) or `RUN_IDEAS_EVAL=1` (the strategy ideas eval). Read `test/eval/README.md` first.
- `RUN_EVAL=1 EVAL_DRY=1 npm run eval` (or `RUN_IDEAS_EVAL=1 EVAL_DRY=1 ...`) makes no API calls and checks the wiring only. Run it after changing a prompt, payload or the eval.
- **A live run spends money.** Never start one, and never raise `EVAL_BUDGET_USD`, without the user's explicit OK for that run. Give the worst-case cost first. Keep API keys in the shell, not in files.
- Fixed checks (`test/eval/lib/eval-gates.ts`) run before the judge. When you change the judge rubric, re-run calibration against human scores (`RUN_CALIBRATION=...`, see the README) before you trust new scores.
- The library in `test/eval/lib/` has its own unit tests, which run in `npm test`.

### 4. End-to-end UI tests (`test/mobilewright/`)

- A separate package with its own `AGENTS.md` and README: follow those inside that folder. In CI, `.github/workflows/ui-tests.yml` builds the debug app and runs `test/mobilewright/scripts/ci-run-android.sh` on a fresh emulator, then `ci-run-ios.sh` on a fresh simulator.
- Android emulator (`npm run test:android`, needs `ANDROID_AVD_NAME`) or iOS simulator (`npm run test:ios`, needs `IOS_SIMULATOR_NAME`; never touch the one in `IOS_MANUAL_NAME`). It clears the app's data on that device. Run it when the user asks, after a UI flow changes, or when "Changes to main" requires the iOS suite. On the owner's Mac, agents may run both suites, and the `test/wdio/` ones, without asking: only on the devices those variables name, and one suite at a time. On anyone else's machine, ask first; an agent that can't ask stops and reports.
- It needs the dev build installed and Metro on 8081, serving the checkout under test; the suite uses no other port. Never stop or restart someone else's Metro: if one holds 8081, wait or ask. Stop only the one you started.
- `test/wdio/` is an optional comparison suite: some of the same scenarios in WebdriverIO and Appium, on the same devices. It is not in CI or the Definition of done; follow its own `AGENTS.md`. Never run it at the same time as the Mobilewright suite.

## Changes to main

`main` only takes changes through a pull request, for everyone, with `checks` and CodeQL passing. The rules are in `.github/rulesets/main.json`; GitHub doesn't read that file, so a change to it must also be applied to the repo's ruleset. Never change the ruleset, or work around it, without the user's OK.

**Local iOS run before merging.** A PR that touches a `push` path in `.github/workflows/ui-tests.yml` (UI source, the Mobilewright suite, `app.json`, the root lockfile or that workflow) merges only after the entire iOS UI suite passes locally. This includes Dependabot, release and `wip/` PRs.

- **Run** `npm run test:ios:record` from `test/mobilewright/`, on exactly the files of the PR's final commit, up to date with main. It records a pass only if no test failed, was flaky or was skipped. Get the diff reviewed first: any later file change needs a new run.
- **If a test fails,** report it and find the cause; don't re-run until it goes green, and never add retries. Only exception: if the only failure is the first-spec flake in #11, run the whole suite once more and report both runs.
- **Put in the PR** the summary the command prints. No personal paths, device IDs or raw logs.
- **On the owner's Mac, agents don't need an OK for the run** (see Testing, layer 4). An agent that can't do the run stops and reports. Without a passing run, the PR waits. GitHub can't check this, so whoever merges must.
- **The pre-push hook** stops a push that needs a run and has none; on `wip/` branches it only warns. Agents never use `--no-verify`, turn hooks off, write a record by hand, or use `wip/` to avoid the run.

## Commits

Small commits, so each one can be added, reviewed or reverted on its own. This holds for every agent, the Hermes harness included.

- **One logical change per commit.** A commit does one thing and can be reverted or cherry-picked alone without breaking the build. Each commit passes the Definition of done on its own.
- **Split by concern:** keep a refactor apart from a behaviour change, a dependency bump and its lockfile apart from the code that uses it, and formatting-only or generated changes apart from hand-written ones.
- **Keep with the change:** its tests, and its `CHANGELOG.md` line.
- **No large files unless needed:** no generated output, binaries, recordings, data dumps or unrelated lockfile churn. When a large file has to go in, give it its own commit and say why in the message.
- **Size:** aim for a diff a reviewer can read in one sitting. If one commit goes over about 400 changed lines (lockfiles not counted), say in the message why it can't be split.
- **Messages** explain why, not only what.
- **Planned work:** one commit per plan step.
- Pull requests are merged with a merge commit, not squashed, so the small commits survive on `main`.

## Versioning and releases

- One version for the app: `app.json` `expo.version`, with `package.json` `version` kept equal. The test packages keep their own versions. The Sessions screen shows it in its footer. The number changes only when a release is cut, never in another pull request.
- Semantic versioning, still 0.x. The level follows what changes for the app's users, not what a dependency calls its own update:
  - **Patch** (0.1.1): fixes, and anything app users don't notice, such as dependency updates, tests, docs and CI.
  - **Minor** (0.2.0): a new feature. While the version is 0.x, also a breaking change, such as a database migration that can't be undone or a changed data format.
  - **Major**: only the user declares it. In 0.x it is the move to 1.0.0, whenever the user decides. From 1.0.0 on, a breaking change needs a major, so stop and ask before you open the pull request.
- **Every pull request states its level** on the first line of its body, with the reason: `Level: patch. App users won't see this change.` For a breaking change in 0.x, write `Level: minor, breaking.` If in doubt between patch and minor, use minor. The reviewer checks it. For a pull request a bot opened, put the line in a comment instead.
- Every user-visible change adds a line under `## [Unreleased]` in `CHANGELOG.md`, in the same commit, under Added, Changed, Fixed, Removed or Security ([Keep a Changelog](https://keepachangelog.com/en/1.1.0/)).
- **Cut a release only when the user asks.** They can ask at any time, for patches alone too. Its level is the highest level among everything merged since the last tag:
  - List it with `git log --first-parent --oneline vX.Y.Z..main`, and read each pull request's level. Where none is stated, judge it from the diff. Skip a change that was reverted before the release.
  - A patch gets no tag of its own, and a minor that wasn't released stays under Unreleased. Both go out with the next release. Releases are cut from main, so one unreleased minor makes the next release a minor. A major is always released and tagged.
- **To cut it:** `npm run release -- patch|minor|major|x.y.z` (add `--dry-run` to preview). On a new `release/vX.Y.Z` branch it bumps both versions, moves the Unreleased notes under the new version and commits `Release vX.Y.Z`. It refuses if Unreleased is empty. When only changes that app users don't notice were merged, first add one line there in its own pull request, such as "Maintenance only: no visible changes." under Changed. The release pull request lists what the level is based on. It changes `app.json` and `package-lock.json`, so it needs the local iOS run (see "Changes to main"). The user merges it.
- **To tag it:** right after that merge, on an up-to-date main, `npm run release -- --tag-current` creates the tag. It never pushes. Merge nothing else between cutting the release and tagging it: the tag goes on main's latest commit. If main moves before the release is merged, close its pull request, delete the release branch locally and on GitHub, and cut it again: the script refuses while the local branch exists. If it moves after, stop and ask.
- **Never push a tag without the user's OK for that exact version,** such as v0.2.0. The OK covers two things, because pushing the tag makes `.github/workflows/release.yml` publish the GitHub Release from that version's changelog section. Never move or reuse a pushed tag: fix a bad release with a new one.
- Leave `ios.buildNumber` and `android.versionCode` unset until store builds go through EAS; then use EAS remote versioning (`appVersionSource: remote`, `autoIncrement`) as a separate change.

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
