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

## Hand-offs

Each worker also gets:

- **Planner:** "Splitting a plan", "What merges how" and "Tier 0 checks" from `harness/merge-rules.md`,
  word for word.
- **Builder:** the approved plan, word for word. If it is split, one pull request at a time.
- **Reviewer:** the diff, the touched files, the rules, the check output, the stated level and tier,
  "Risk tiers" in `harness/AGENTS.md`, all of `harness/merge-rules.md`, and the plan's Out of scope
  and Proof sections. Nothing about how the planner or builder got there.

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

### Moving to phase 4

Only the owner moves the phase, by changing "Current phase" in `harness/AGENTS.md`.
Meeting these criteria never moves it. The orchestrator may propose the move on an issue
once all four hold, with a link to the evidence for each:

1. **Five clean tier 0 pull requests in a row,** merged by the owner in phase 3, with at
   least one from group 1 and one from group 2. For this count, clean means 7 days since
   the merge with no fault traced to it, even if its row still says "open". Pull requests
   for the same issue count as one.
2. **The orchestrator would have been right each time.** Before each of the five was
   merged, it commented `[harness] Would merge <sha>` on the pull request, with the
   evidence for every tier 0 condition. The reviewer had cleared that commit and agreed
   with the tier and group, and the owner merged that same commit.
3. **Both commands were rehearsed.** The owner merged one of the five with the merge
   command above. The builder reverted one of the five in a throwaway clone, with
   `git revert -m 1 <merge-sha>`, and the Definition of done passed there. Nothing from
   the clone is pushed.
4. **No unexplained failure** since the first of the five was merged: not in `checks` or
   CodeQL on main or on a tier 0 pull request, nor in a recorded local iOS run for tier 0
   work. The record keeps only passes, so the orchestrator notes every such run that
   doesn't pass on the issue or pull request when it happens. A failure is explained once
   its cause is known and linked.

The count starts again at zero if a tier 0 pull request turns out bad, or if anyone finds
after a "Would merge" comment that the commit should not have been merged.

Five in a row shows that the steps work, not that bad changes are rare: the true rate of
bad ones could still be as high as 45%. The worst one could make a test miss a bug in the
app, or bring in a harmful dev package that runs on a developer's machine and in CI.

The first merge in phase 4 is also the first real test that the harness's GitHub account
can merge. Do it in a session with the owner.

### Moving back to phase 3

A merge is wrong if its row in the change record turns bad, if it wasn't tier 0, if the
reviewer hadn't cleared that commit, or if any other check it needed was skipped or hadn't
passed. The stop above then applies at once. It also applies when a check that these
merges rely on turns out to pass when it should fail.

The owner then says to go on, or moves back to phase 3 by changing "Current phase". The
orchestrator recommends moving back if the tier, the review or a check was wrong or
skipped, or if it is the second wrong merge since phase 4 began. After a move back, the
count for phase 4 starts again at zero.

### Changing the phase

One pull request changes the phase everywhere it is stated: "Current phase" in
`harness/AGENTS.md`, the status in `harness/README.md`, and the row marked "current" in
the phase table of `docs/harness-architecture.html`, with a line in its revision history.
This must print three lines that name the same phase:

```bash
git grep -nE '^## Current phase:|^\*\*Status: phase|<b>[0-9], current</b>' -- harness docs
```
