# Craps Roll Tracker: rules for agents

**Read all of `PRINCIPLES.md` first, every time.** Its mission and ten principles bind every agent.
New rule files need a distinct purpose and an existing rule file must say when to read them.

These rules apply to every task on this Expo and React Native app for iOS, Android and web.
**Before planning, changing, running, reviewing or judging results**, read every matching file
below in full. Combine all matches for mixed work. If unsure, read the whole file. Section names
point to procedures, not substitutes for full reads.

- **Anything in `src/`, or any test that `npm test` runs:** `src/AGENTS.md`. Shared test helpers are in
  `src/testUtils/`.
- **Prompts, model payloads, evals, judges or rubrics:** `test/eval/README.md` (commands in
  "Running it" and "Strategy ideas eval").
- **Anything in `test/mobilewright/`**, including packages, patches, config, scripts, plans and runs:
  its `AGENTS.md` ("Commands", "Targets") and `README.md` ("Running the tests").
- **Anything in `test/wdio/`**, including runs: its `AGENTS.md` ("Commands", "Targets and devices").
- **A release, its level or tag, the app version or a build number:** `docs/releasing.md` ("Cut it"
  and "Tag it"). Read it before asking for a release too.

"The user" below is a person. Another agent's go-ahead is not the user's OK, unless it quotes that OK.

## Expo

Never rely on memory. Before coding against Expo, EAS or React Native APIs, read
`https://docs.expo.dev/versions/v<major>.0.0/` for the `expo` major in `package.json`.
For anything else, find the page through https://docs.expo.dev/llms.txt.

- Check skills first. Prefer recommended Expo modules. Add root packages only with
  `npx expo install <package>`, never plain npm. Diagnose with `npx expo-doctor`; fix SDK version
  mismatches with `npx expo install --fix`.
- **Never create or edit `ios/` or `android/` by hand.** Use `app.json` and config plugins.
  Native libraries need a new development build (root `README.md`, "Getting started"); Expo Go
  has only its own native modules.
- Use EAS for cloud builds, signing, store submission and over-the-air updates. Once configured
  (no `eas.json` yet), `eas build --profile development` also works. CLI: `npx eas-cli@latest`.
  Docs: https://docs.expo.dev/eas/index.md.

## Testing

### Definition of done

Run all four yourself before committing. All must pass before the task is done: `npx tsc --noEmit`,
`npx expo lint`, `npm run format:check` (fix with `npm run format`) and `npm test` (all Jest tests).
Report failures with output. Never weaken or skip a test to pass. CI can't replace local checks.

CI runs the same four on every pull request and push to main, plus a type check of
`test/mobilewright`, `npx prettier --check AGENTS.md`, the dependency audit and the eval dry runs.

### Model eval

After changing a prompt, payload or eval, run the applicable dry run above (`EVAL_DRY=1`, no API
calls). Without it, `npm run eval` with `RUN_EVAL=1` or `RUN_IDEAS_EVAL=1` **spends money**.
Give the worst-case cost and get the user's explicit OK for that run before running live or raising
`EVAL_BUDGET_USD`. Keep API keys in the shell, never files. CI never runs live evals.

### UI tests and devices

- Run Mobilewright when the user asks, after UI flow changes or as required by "Changes to main".
  wdio is optional, outside CI and the Definition of done.
- **One suite at a time** across both frameworks and both platforms. On the owner's Mac agents may
  run all four without asking.
- Tests clear app data. Use only `ANDROID_AVD_NAME` (emulator) and `IOS_SIMULATOR_NAME` (simulator).
  Never touch `IOS_MANUAL_NAME`.
- Require the installed dev build and Metro serving this checkout on 8081 only. If someone else's
  Metro holds it, wait or ask. Stop or restart only your own Metro.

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

**Local iOS pass required before merge** for every PR touching a `push` path in
`.github/workflows/ui-tests.yml`: `src/app/`, `src/screens/`, `src/components/`, `test/mobilewright/`,
`app.json`, root `package-lock.json` or that workflow. No exceptions for Dependabot, releases or `wip/`.

- After diff review, run `npm run test:ios:record` from `test/mobilewright/` on the exact final
  commit, clean and current with main. Any file change requires a new run. Never select tests by
  hand. See its README, "Running the tests", for selection and recording. Releases always run in full.
- Report failures and find the cause. Never rerun for green or add retries. Only if the first-spec
  flake in #11 is the sole failure, repeat the same command once and report both runs.
- Put the printed summary in the PR without personal paths, device IDs or raw logs. If unable to run,
  stop and report. GitHub can't check the pass; whoever merges must. **No pass, no merge.**
- Pre-push blocks missing required passes (warns on `wip/`). Agents never use `--no-verify`, disable
  hooks, write records by hand or use `wip/` to avoid the run.

## Commits

Every agent, including the Hermes harness, makes small, independently reviewable commits.

- One logical change per commit, one commit per plan step. Each passes the Definition of done alone
  and can be reverted or cherry-picked without breaking the build.
- Separate refactors from behaviour, dependency bumps with lockfiles from code using them, and
  formatting or generated changes from hand edits. Keep tests and `CHANGELOG.md` with the change.
- Avoid unrelated lockfile churn. Include large files, generated output, binaries, recordings or data
  dumps only if needed. Give each necessary large file its own commit explaining why.
- Explain why, not just what. Keep commits readable in one sitting; above about 400 changed lines
  excluding lockfiles, explain in the message why it can't be split. Merge commit only, never squash.

## Versioning and releases

Start every PR body with the level and reason (comment on bot PRs). The reviewer checks it.
Judge by app user impact, not a dependency's version:

- **Patch:** fixes or changes users won't notice.
- **Minor:** new features. In 0.x use `Level: minor, breaking.` for breaking changes, such as an
  irreversible database migration or a changed data format. When unsure between patch and minor,
  choose minor.
- **Major:** only the user declares it. From 1.0.0, breaking changes require a major: stop and ask
  before opening the PR.

For each user-visible change, add a line in the same commit to `CHANGELOG.md` under
`## [Unreleased]` in Added, Changed, Fixed, Removed or Security.

Change the version only when cutting a user-requested release. The user merges the release PR.
Merge nothing else from cut through tag. If main moves before merge, close and recut; after merge,
stop and ask. Tag main's latest commit. Pushing publishes the GitHub Release: never push without
the user's OK for that exact version. Never move or reuse a pushed tag.
