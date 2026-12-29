# Harness: merge rules

Who may merge what, and the checks behind it. Read this file before you set, state,
check, hand over or propose to change a tier, group or candidate kind, before you decide
on a split, and before any merge. Never work from memory. `harness/AGENTS.md`, "Risk
tiers", defines the tiers.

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
- Rules and sources: every AGENTS.md and SOUL.md, `harness/`, skills,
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
  every spec that uses it, on Android, then iOS, and shows both results. Both test
  packages' AGENTS.md require it, and CI doesn't do it before the merge. For
  Mobilewright, the recorded iOS run covers the iOS half.
- **Shared helpers and wdio specs:** the reviewer checks that every test using the
  changed code still fails when the thing it tests is broken, with no check, wait or
  error removed, loosened or hidden.

## Candidates for low risk

These kinds of change are tier 1, group 3, and the owner merges them. A kind can move to
a low-risk tier later, if its record is good enough.

- **Added unit test cases:** new cases in a unit test file that already exists in `src/`,
  except `src/app/`, or in `test/eval/lib/`. The change only adds lines:
  `git diff --numstat --no-renames origin/main...HEAD` shows 0 removed for every file. It
  adds whole test cases and their imports, with no `jest.mock`, snapshot, `skip`, `only`
  or setup and teardown code. The count of passing tests goes up by the cases added.
- **UI test plans:** files named `test/mobilewright/specs/<feature-name>.md` whose first
  line starts with `# Test Plan:`. Nothing else there counts, such as an AGENTS.md. They
  need the recorded local iOS run, because the path is covered.
- **Lockfile-only security updates:** the root `package-lock.json` and the change's own
  line in `CHANGELOG.md`, to fix a published advisory. All of these must hold:
  - no changed lockfile entry is marked `dev` or `devOptional`, before or after. If any
    is, the kind is "none", and "What merges how" alone decides the group
  - npm resolved it again within the ranges its parents already accept. No entry is added
    or removed, and none that changed has an install script
  - each new version has been on npm for at least 7 days, and `npm audit signatures`
    passes
  - the audit shows nothing new, and both project fingerprints are unchanged
  - the "Same app" check below finds no difference
  - the recorded local iOS run passed

**Which kind it is**

- A pull request is of a kind only if every file in it fits that kind.
- The builder names the kind on the tier line:
  `Tier: 1, group 3, candidate: UI test plans. <reason>`. The reviewer decides from the
  diff. If it disagrees or can't tell, the kind is "none".
- Only the owner adds a kind to this list. Pull requests merged before that don't count
  for it.

**"Same app" check:** builds the app's JavaScript and its native projects before and after
the change, and compares them. Run it in a new clone outside the repo, never during a UI
run:

```bash
export CI=1
build() {
  git checkout -qf --detach "$1" && npm ci && rm -rf ios android &&
    npx expo export --clear --output-dir "$out/$2/js" &&
    npx expo prebuild --no-install && mv ios android "$out/$2/"
}
out="$(mktemp -d ../same-app.XXXXXX)" && build <main-sha> before &&
  build <branch-sha> after && diff -r "$out/before" "$out/after"
```

- Run the whole block for every comparison, so that each gets its own new output folder.
- It passes only if the last command, from `out=` to `diff`, exits with 0 and `diff` prints
  nothing. Both `js` folders must hold bundles for iOS, Android and web.
- The check is new. Before it counts for anything, build the same main commit twice and
  show that `diff` prints nothing. Link that result in the change record. If the two
  differ, no pull request can be of this kind until the owner approves another check.
- It can't see a tool that only acts while the native app is compiled, or what a package
  does on the machine that runs it.

**Moving up:** only the owner decides, by merging a pull request that changes these
rules. The orchestrator may propose it once the kind has 20 clean pull requests in a row,
merged over at least 8 weeks.

- Pull requests for the same issue count as one. One without an issue doesn't count.
- One that the reviewer didn't clear, or where it found anything high or critical, doesn't
  count as clean.
- 20 in a row is still a small sample: the true rate of bad ones could be as high as 14%.
  So the proposal also says what the worst bad one could do.

**Moving down:** one bad pull request ends a kind's low-risk status at once, without
waiting for a rule change, and its count starts again at zero. A bad pull request that
mixes kinds counts against the kind its fault was in.

**Merging:** phase 4 covers tier 0 only. Merging a low-risk kind without the owner needs a
later phase of its own, which only the owner can add.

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

## Merging without the owner

Off until phase 4. Before that, the owner merges everything.

- Merge only a tier 0 pull request, and only the commit that the reviewer cleared
  and CI passed: `gh pr merge <number> --merge --match-head-commit <sha>`.
- If main has moved, GitHub won't merge until the pull request's branch is updated
  from it. That makes a new commit with different files, so before merging it:
  - wait for CI again
  - repeat the local iOS run if the pull request is in group 2 or changes a covered
    path
  - have the reviewer clear the new commit. If the pull request's own diff is the
    same, it only needs to confirm that.
- Update only the pull request's branch. Never push to main.
- If a merge turns out wrong, open a pull request that reverts it and tell the
  owner. Merge nothing else on your own until the owner says so.
