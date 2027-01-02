# Harness: merge rules

Who may merge what, and the checks behind it. Read this file before you set, state,
check, hand over or propose to change a tier, group or candidate kind, before you decide
on a split, before any hand-off, before accepting its result and before any merge.
Never work from memory. `harness/AGENTS.md`, "Risk tiers", defines the tiers.

## What merges how

A pull request with parts in different groups takes the strictest one: 3, then 2,
then 1. Until phase 4, the owner merges every group.

**1. Merges automatically**

- wdio packages: `devDependencies`, `overrides` and the lockfile in `test/wdio/`.
- wdio test code: `test/wdio/test/`, specs and data included, and
  `test/wdio/scripts/`.
- Shared scripts in `test/scripts/`.
- New unit tests, except the ones in groups 2 and 3.
- Unit test helpers in `src/testUtils/`.
- `README.md`, `test/wdio/README.md`, and a change's own line under Unreleased in
  `CHANGELOG.md`.

**2. Merges automatically after the recorded local iOS run**

- Root dev tools, such as ESLint, Prettier, Jest and TypeScript: `devDependencies`
  and dev-only `overrides` in the root `package.json`, and its lockfile.
- Mobilewright packages: the same parts of `test/mobilewright/`.
- Mobilewright page objects and helpers: `src/pageobjects/`, `src/utils/` and
  `src/platform.ts` in `test/mobilewright/`.
- New unit tests in `src/screens/` or `src/components/`.

**3. The owner merges**

- App code, production dependencies, native config, and Expo SDK updates, jest-expo
  and eslint-config-expo included. Also a Dependabot app-group pull request with any
  production package in it.
- Every minor, major and release pull request.
- Workflows, GitHub Actions version updates included, git hooks, and `scripts/`.
- Lint, type check and test settings: `wdio.conf.ts`, `mobilewright.config.ts`, every
  `tsconfig.json`, and all other parts of a `package.json`, such as `scripts`.
- Rules and sources: `PRINCIPLES.md`, every AGENTS.md and SOUL.md, `harness/`, skills,
  `docs/harness-architecture.html`, `docs/releasing.md`, `docs/craps-payouts.md`,
  `docs/bet-minimums.md`, and the docs in `test/mobilewright/` and `test/eval/`.
- Changes to existing tests, mocks, fixtures, snapshots or expected values, removal
  included. The wdio test code in group 1 is the one exception.
- In `test/mobilewright/`: `tests/`, `specs/`, `src/fixtures/`, `src/assertions/`,
  `patches/` and `scripts/`.
- New test files in `src/app/`: Expo Router makes every file there a screen.
- Anything not listed.

## Tier 0 checks

- **App code** is every file under `src/` except tests, whose names end in `.test.ts`
  or `.test.tsx`, and `src/testUtils/`. Mocks and fixtures count as app code.
- **A new unit test** is a new file with such a name, in `src/` or `test/eval/lib/`. A
  case added to an existing file is a change to it. The new file has no `jest.mock`,
  snapshot, or skipped test.
- **App code never imports tests or their helpers.** This may list only
  `src/domain/coach/edge/__fixtures__/sessions.ts`, which only tests import:
  `git grep -lE "testUtils|\.test['\"]" -- src ':!src/testUtils' ':!*.test.ts' ':!*.test.tsx'`
- **Dev-only** means that every package entry the change adds, updates or removes in
  the root `package-lock.json` is marked `dev` or `devOptional`. The project's own
  entry, `""`, has no mark: in it, only `devDependencies` may change. Otherwise it is
  group 3.
- **wdio code or packages:** CI never checks them, so the builder shows
  `npm ci --prefix test/wdio` and `npm run typecheck --prefix test/wdio` passing.
- **Shell scripts:** no check runs them before the merge, so the builder shows
  `shellcheck -x -P SCRIPTDIR test/scripts/*.sh test/wdio/scripts/*.sh` passing. A
  change to which device or process a script picks, or to what it clears or stops, is
  group 3.
- **Page objects and screen classes:** after changing a function, the builder reruns
  what uses it, on Android, then iOS, and shows both results. Both test packages'
  AGENTS.md require it, and CI doesn't do it before the merge.
  - **Mobilewright** page objects, assertions and utils: the tests that use it.
    `npm run test:ios:record -- --list` names them and prints the Android command. The
    recorded iOS run covers the iOS half.
  - **wdio:** every spec that uses it.
- **Shared helpers and wdio specs:** the reviewer checks that every test using the
  changed code still fails when the thing it tests is broken, with no check, wait or
  error removed, loosened or hidden.

## Candidate kinds

Some tier 1, group 3 changes are of a kind that could become low risk later. The kinds are
in `harness/auto-merge-rules.md`, "Candidates for low risk".

- **The kind is "none",** without reading that file, if the change is tier 0 or if any
  file in it is not one of these: a `.test.ts` or `.test.tsx` file, a file in
  `test/mobilewright/specs/`, the root `package-lock.json`, or `CHANGELOG.md`.
- **Otherwise, or if unsure,** read that file in full before you set, state, check, hand
  over or propose to change the kind.

## Splitting a plan

**Split a plan that mixes groups** from "What merges how" where there is a clear
break, so that the tier 0 part can merge without waiting for the owner.

- Each part gets its own branch and pull request. The plan lists each one's steps,
  level, tier and group, and the merge order.
- Each part must make sense alone: it passes the Definition of done, can be reverted
  alone, and is correct without the others. Keep a change with its tests, and with
  the docs that would be wrong without it.
- Merge a group 1 part before another part's iOS run. A pass counts only for the
  exact files, up to date with main, so merging it later means a new run. Don't
  split where that adds an iOS run for little gain.
- If there is no clear break, keep one pull request and say so in one line. Never
  split to get around a tier or to make a change look smaller than it is.
- Until phase 4, split only where it also makes the review easier: the owner merges
  every part anyway.

## Hand-offs

Each worker also gets:

- **Planner:** "Splitting a plan", "What merges how" and "Tier 0 checks" from `harness/merge-rules.md`,
  word for word.
- **Builder:** the approved plan, word for word. If it is split, one pull request at a time.
- **Reviewer:** the diff, the touched files, the rules, the check output, the stated level and tier,
  "Risk tiers" in `harness/AGENTS.md`, all of `harness/merge-rules.md` and of
  `harness/auto-merge-rules.md`, and the plan's Out of scope and Proof sections. For
  `auto-merge-rules.md`, naming it is enough: the reviewer reads it in full from `main`. Nothing about
  how the planner or builder got there.

Every hand-off states the level and tier. The builder puts both at the top of the pull request:
`Level: patch. <reason>`, then `Tier: 0, group 2. <reason>`. For a candidate kind, add its text;
the builder names the kind on the tier line.

Every hand-off also states:

- **for a `push` path in `.github/workflows/ui-tests.yml`:** that it needs the recorded local iOS run
  (root `AGENTS.md`, "Changes to main") after the reviewer clears the local diff and before the push. If
  it can't be done or doesn't pass, the builder stops before the push and reports. It never uses
  `--no-verify` or a `wip/` branch to get past the hook

For a change to one of those `push` paths, check that the tree in the recorded iOS run's summary matches
the pull request's final commit, and that a release's summary says FULL. Give the summary to the reviewer,
who compares it with `npm run test:ios:record -- --list` on that commit. Any later file change in that pull
request needs a new review and a new run.
