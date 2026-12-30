# Releasing

Read this before any release work: planning, asking for approval, cutting, reviewing or tagging a
release, working out its level, or changing the app's version or a build number. In the maintenance
harness, read it immediately after a minor merges too. The root `AGENTS.md`, "Versioning and releases",
defines the levels.

## The version

- The app has one version: `expo.version` in `app.json`, with `version` in `package.json` kept equal.
  The Sessions screen shows it in its footer. The test packages keep their own versions.
- It follows Semantic Versioning, still 0.x. The move to 1.0.0 is a major, whenever the user decides.
- Leave `ios.buildNumber` and `android.versionCode` unset until store builds go through EAS. Then use EAS
  remote versioning (`appVersionSource: remote`, `autoIncrement`), as a separate change.

## When, and at which level

- **Cut a release only when the user asks.** They can ask at any time, for patches alone too.
- **The level** is the highest one among everything merged since the last tag. List it with
  `git log --first-parent --oneline vX.Y.Z..main`, and read each pull request's level. Where none is
  stated, judge it from the diff. Skip a change that was reverted before the release.
- Merging a patch or a minor doesn't make a release by itself: a patch gets no tag of its own, and an
  unreleased minor stays under Unreleased. Both go out with the next release. Releases are cut from main,
  so one unreleased minor makes the next release a minor. A major is always released and tagged.

## Cut it

1. **If only changes that app users don't notice were merged,** first add one line under Unreleased in
   its own pull request, such as "Maintenance only: no visible changes." under Changed. The command
   refuses if Unreleased is empty.
2. **Run** `npm run release -- patch|minor|major|x.y.z` on an up-to-date main (`--dry-run` previews it).
   On a new `release/vX.Y.Z` branch, it bumps both versions, moves the Unreleased notes under the new
   version and commits `Release vX.Y.Z`.
3. **Open the pull request.** It lists what the level is based on. It changes `app.json` and
   `package-lock.json`, so it needs the local iOS run (root `AGENTS.md`, "Changes to main"). That is the
   entire suite, which the command picks by itself: its summary says FULL. The user merges it.

Merge nothing else between cutting the release and tagging it: the tag goes on main's latest commit.

- **If main moves before the release is merged,** close its pull request, delete the release branch
  locally and on GitHub, and cut it again. The script refuses while the local branch exists.
- **If main moves after that,** stop and ask.

## Tag it

1. Right after the merge, on an up-to-date main, run `npm run release -- --tag-current`. It creates the
   tag and never pushes.
2. **Never push a tag without the user's OK for that exact version,** such as v0.2.0. The OK covers two
   things, because pushing the tag makes `.github/workflows/release.yml` publish the GitHub Release from
   that version's changelog section.
3. Never move or reuse a pushed tag: fix a bad release with a new one.

## In the maintenance harness

The user is the owner. The orchestrator follows these rules:

- **After the owner merges a minor,** ask once: release it now, or leave it for the next release? No
  answer means leave it. Don't ask for a major: it is always released.
- **Each release is a work item** with its own issue, key `release:v0.2.0`. Before it is cut, ask there
  for one OK that names the exact version, what its level is based on, and the tag push, which also
  publishes the GitHub Release. If the owner answers in the orchestrator's session, record it on the
  issue. This OK stands in for the plan.
- **The order:** the builder cuts the release branch, the reviewer clears it, the iOS run passes, the
  builder pushes and opens the pull request, CI passes, the owner merges, the orchestrator tags.
- **Before the orchestrator tags,** check that main's latest commit is the merge of the release pull request.
  If it isn't, stop and ask.
- **Only the orchestrator pushes the tag,** and only that one: `git push origin v0.2.0`. Then check that
  the GitHub Release exists, and report it.
