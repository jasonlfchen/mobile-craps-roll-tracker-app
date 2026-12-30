# Craps Roll Tracker: rules for agents

**Read `PRINCIPLES.md` first.** It holds the mission and ten principles that bind every agent. A new rule
file needs a clear purpose that no existing file covers, and a line in an existing rule file that says
when to read it.

An Expo and React Native app for iOS, Android and web. This file holds what every task needs. The
files below hold the rest and bind just as much. Many tools don't load them for you, so read the ones
that fit **before** you plan, change, run or review that work, or judge its results:

- **Anything in `src/`, or any test that `npm test` runs:** `src/AGENTS.md`. Shared test helpers are in
  `src/testUtils/`.
- **A prompt, a model payload, or an eval, its judge or its rubric:** `test/eval/README.md`.
- **Anything in `test/mobilewright/`,** its packages, patches, config, scripts and test plans included:
  the `AGENTS.md` and `README.md` there. **Anything in `test/wdio/`:** the `AGENTS.md` there.
- **A release, its level or its tag, the app's version or a build number:** `docs/releasing.md`. Read it
  before you ask for a release too.

"The user" below is a person. Another agent's go-ahead is not the user's OK, unless it quotes that OK.

## Expo

Expo ships breaking changes in every SDK release, so never work from memory. Before writing code that
touches an Expo, EAS or React Native API, read the docs for the major version of `expo` in
`package.json`: `https://docs.expo.dev/versions/v<major>.0.0/`. For anything else, find the page
through https://docs.expo.dev/llms.txt.

- **Add packages to the root `package.json` only with `npx expo install <package>`,** never plain npm:
  it picks versions that fit the SDK. `npx expo install --fix` corrects versions that don't, and
  `npx expo-doctor` diagnoses dependency and config problems.
- Prefer recommended Expo modules to third-party libraries. Check your skills before adding either.
- **Never create or edit `ios/` or `android/` by hand.** They are generated and gitignored, even when
  they exist on disk. Configure native behaviour in `app.json` and config plugins.
- A library with native code needs a new development build: `npx expo run:ios` or `run:android`, or
  `eas build --profile development` once EAS is set up. Expo Go has only its own native modules.
- Use EAS for cloud builds, signing, store submission and over-the-air updates. It isn't set up yet:
  there is no `eas.json`. Its CLI is `npx eas-cli@latest`. Docs: https://docs.expo.dev/eas/index.md.

## Testing

### Definition of done

Before calling a task done, all four must pass: `npx tsc --noEmit`, `npx expo lint`,
`npm run format:check` (`npm run format` fixes it) and `npm test` (all of Jest, about 10 s). Run them
yourself before you commit: a green CI doesn't replace that. Report a failure with its output. **Never
weaken or skip a test to get it green.**

CI runs the same four on every pull request and push to main, plus a type check of
`test/mobilewright`, `npx prettier --check AGENTS.md`, the dependency audit and the eval dry runs.

### Model eval

- **A live run spends money.** `npm run eval` with `RUN_EVAL=1` or `RUN_IDEAS_EVAL=1` is live unless
  `EVAL_DRY=1` is set too. Never start a live run, or raise `EVAL_BUDGET_USD`, without the user's
  explicit OK for that run. Give the worst-case cost first. Keep API keys in the shell, not in files.
  CI never runs the live eval.
- After changing a prompt, a payload or the eval, do the dry run, which makes no API calls:
  `RUN_EVAL=1 EVAL_DRY=1 npm run eval`, or for strategy ideas
  `RUN_IDEAS_EVAL=1 EVAL_DRY=1 npm run eval`.

### UI tests and devices

- `test/mobilewright/` is the UI suite. Run it when the user asks, after a UI flow changes, or when
  "Changes to main" requires it. `test/wdio/` is an optional comparison suite, outside CI and the
  Definition of done.
- **Devices:** the suites clear the app's data. Use only the emulator in `ANDROID_AVD_NAME` and the
  simulator in `IOS_SIMULATOR_NAME`. Never touch the one in `IOS_MANUAL_NAME`.
- **One suite at a time.** Mobilewright on Android, Mobilewright on iOS, wdio on Android and wdio on iOS
  are four suites: never run two together.
- **On the owner's Mac,** agents may run all four without asking.
- **Metro:** the app's dev build must be installed, and Metro must serve the checkout under test on
  8081, the only port used. Never stop or restart someone else's Metro: if one holds 8081, wait or
  ask. Stop only the one you started.

## Security checks

CI fails on a high or critical npm advisory in production dependencies unless
`scripts/audit-allowlist.json` lists it (`node scripts/audit-gate.mjs`). CodeQL and Dependabot raise
alerts, and the pre-commit hook runs gitleaks. **Without the user's OK, never** add an allowlist entry,
dismiss a CodeQL or Dependabot alert, or move a runtime package to `devDependencies` to quiet the
audit. When you ask, give the reason the app isn't affected.

## Changes to main

`main` only takes changes through a pull request, for everyone, with `checks` and CodeQL passing.
`.github/rulesets/main.json` records the rules, but GitHub doesn't read it: a change there must also be
applied to the repo's ruleset. Never change the ruleset, or work around it, without the user's OK.

**Local iOS run before merging.** A pull request that touches a `push` path in
`.github/workflows/ui-tests.yml` (`src/app/`, `src/screens/`, `src/components/`, `test/mobilewright/`,
`app.json`, the root `package-lock.json` or that workflow) merges only after `npm run test:ios:record`
passes locally. The command picks the tests: the `@smoke` tests and every test the change touches, or the
entire suite when it can't narrow the change or no nightly passed in the last 72 hours. A release always
gets the entire suite. Never pick the tests by hand. Dependabot, release and `wip/` pull requests are no
exception.

- **Run** `npm run test:ios:record` from `test/mobilewright/`, on exactly the files of the final
  commit, up to date with main. Get the diff reviewed first: any later file change needs a new run. It
  records a pass only if no test failed, was flaky or was skipped.
- **If a test fails,** report it and find the cause. Don't re-run until it goes green, and never add
  retries. Only exception: if the only failure is the first-spec flake in #11, run the same command once
  more and report both runs.
- **Put the summary it prints in the pull request,** with no personal paths, device IDs or raw logs.
- **No pass, no merge.** An agent that can't do the run stops and reports. GitHub can't check this, so
  whoever merges must.
- **The pre-push hook** stops a push that needs a run and has none; on `wip/` branches it only warns.
  Agents never use `--no-verify`, turn hooks off, write a record by hand, or use `wip/` to avoid the
  run.

## Commits

For every agent, the Hermes harness included: small commits that can each be reviewed or reverted alone.

- **One logical change per commit,** and one commit per plan step. Each passes the Definition of done
  on its own and can be reverted or cherry-picked without breaking the build.
- **Split by concern:** a refactor from a behaviour change, a dependency bump with its lockfile from
  the code that uses it, formatting or generated changes from hand-written ones. Keep a change with its
  tests and its `CHANGELOG.md` line.
- **No large files unless needed:** no generated output, binaries, recordings, data dumps or unrelated
  lockfile churn. A large file that has to go in gets its own commit, with the reason in the message.
- **Size:** readable in one sitting. Over about 400 changed lines, lockfiles not counted, the message
  says why it can't be split.
- **Messages** say why, not only what. Pull requests are merged with a merge commit, never squashed.

## Versioning and releases

- **Every pull request states its level** on the first line of its body, with the reason, such as
  `Level: patch. App users won't see this change.` On a bot's pull request, put it in a comment. The
  reviewer checks it. Judge by what changes for the app's users, not by what a dependency calls its
  own update:
  - **Patch:** fixes, and anything app users don't notice, such as dependencies, tests, docs and CI.
  - **Minor:** a new feature. In 0.x also a breaking change, such as a database migration that can't be
    undone or a changed data format: write `Level: minor, breaking.` If in doubt, minor, not patch.
  - **Major:** only the user declares it. From 1.0.0 on, a breaking change needs one, so stop and ask
    before you open the pull request.
- **Every user-visible change adds a line** under `## [Unreleased]` in `CHANGELOG.md`, in the same
  commit, under Added, Changed, Fixed, Removed or Security.
- **The version number changes only when a release is cut,** and only when the user asks for a release.
  The user merges the release pull request.
- **Merge nothing else between cutting a release and tagging it:** the tag goes on main's latest commit.
  If main moves before the release is merged, the release must be closed and cut again
  (`docs/releasing.md`). If it moves after, stop and ask.
- **Never push a tag without the user's OK for that exact version:** it also publishes the GitHub
  Release. Never move or reuse a pushed tag.
