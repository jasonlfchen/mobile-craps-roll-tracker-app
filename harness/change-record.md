# Harness: change record

How merged pull requests turned out. The orchestrator reads this file at every run,
before it adds or changes a row at any other time, and before it judges how a pull
request turned out. Whenever one turns out bad, even if its kind is "none" or its row
must not change yet, also read "Moving down" in `harness/auto-merge-rules.md`: it
takes effect at once.

## Change record

One issue, titled "Change record" with the key `harness:change-record`, holds a table
with one row per merged pull request. It is not a work item, so it stays off the board.
Only the orchestrator edits the table. The builder never does.

- **After a merge,** add a row: the pull request, its merge date, its tier and group, its
  candidate kind or "none", the review, and the outcome "open". The review says whether
  the reviewer cleared the final commit and agreed with the tier and group, how many
  rounds it took, and the highest severity in any round. The review also names the
  models that built and reviewed it, as the hand-off results show them.
- **Tier 0 rows count towards phase 4.** When one has gone 7 days without a fault, or
  turns bad, read "Moving to phase 4" in `harness/auto-merge-rules.md`. In phase 4, a
  bad one stops merging: read "Moving back to phase 3" there.
- **Change "open" to "bad"** as soon as a fault is traced to it, or to "clean" after 14
  days without one. Link the evidence.
- **Bad** means that any of these traces back to the pull request:
  - all or part of it was reverted because it was wrong
  - a later change had to correct something it broke or got wrong. Building on it, or a
    new decision by the owner, doesn't count
  - a check on main or a nightly run failed because of it. A flake that was there before
    doesn't count
  - it brought in a new security or CodeQL alert. An advisory published later about a
    version it didn't change doesn't count
  - a test it added or changed passes when the thing it tests is broken
- **To find the cause,** use `git blame` on the lines the fix changed, or the first commit
  that failed. If the cause of a failure isn't known, the row stays open.
- **If in doubt, it is bad.** Only the owner can overrule that.
- **A fault found after the 14 days still counts.** Change the row to bad.
- **The exception is an unfixed weakness in the app.** Leave the row as it is and write
  nothing public about it: even "bad" would point to it. Put the outcome in the draft
  security advisory and tell the owner. It counts as bad at once, but change the row only
  when the fix is released.

## Trust measures

These records are separate from the table and never grant approval. Start at GitHub's UTC
`merged_at` for the pull request from this repo's `harness/44-trust-measures` into `main`.
Verify the merge first. Don't backfill, including the rollout's own review.

Only the orchestrator records events, during authorized interactive work, never the scheduled
digest. Check IDs and evidence across related threads. Automatic duplicate checks cover only
the two reporting weeks and selected older threads, not all history. Record once at the origin;
link later observations to it. For an unfixed app weakness use the private advisory instead:
no public record or hint of a gap. Never include secrets, personal paths or raw logs.

Use one ordinary issue or pull request conversation comment per event. Start with
`[harness] [harness-log v1] type=TYPE id=ID evidence=LINK`, then the fields below in order.
One line, single spaces, no other text. One final LF or CRLF is optional. No trailing spaces,
tabs, other controls or extra lines. Use a stable ID unique in that thread (1–32 ASCII
letters, digits, hyphens or underscores). Links are full GitHub permalinks in this repo:
`https://github.com/jasonlfchen/mobile-craps-roll-tracker-app/` followed by
`issues/N#issuecomment-C`, `pull/N#issuecomment-C` or `commit/` and the full lowercase SHA.
Use a public-safe summary comment to link other evidence when needed.

- `decision`: `about=plan|priority|tier|level result=agreed|changed`. Only the owner decides.
  Count one explicit answer per recommendation subject and occasion, not per message, revision
  or pull request. Acceptance unchanged is agreed; rejection or material change by the owner
  is changed. Exclude harness revisions before the answer, equal choices, silence, pending
  requests and routine merges. Link the recommendation and answer in the summary. For a plan
  approval start the normal summary with `[harness] Plan approved:` then a space and the
  recommendation permalink. Use that summary's permalink as the plan decision's evidence.
- `finding`: `severity=critical|high|medium|low` then
  `first=tests|break-code|reviewer|ci|local-ios|orchestrator|owner|none|unknown`. Count each
  confirmed underlying problem once, not symptoms, runs or rounds. Credit the earliest
  evidenced detection, not the reporter or fixer. CI alone finding it is `ci`; deliberate
  mutation is `break-code`. Use `none` only with evidence it escaped past merge, `unknown`
  for uncertain order. Exclude suggestions, false positives and unrelated pre-existing flakes.
  Never rank checks or infer redundancy from low counts.
- `review`: `result=cleared|not-cleared`. Record the final verdict on the pull request even
  without findings. Use a new ID for a later verdict. The latest valid receipt by original
  creation time then numeric comment ID wins. Either verdict establishes coverage only.
  Correcting a receipt doesn't reorder it; voiding the latest reveals the preceding valid one.
- `amendment`: `target=ORIGINAL requested-by=owner reason=classification|attribution|duplicate|invalid`
  then `action=replace|void`. Only on owner request: evidence links the request or its public-safe
  session record. Post later on the same thread with a fresh ID. Target the original comment
  permalink, never another amendment. For replacement
  append all the original type's fields after the common fields (for example, both `about` and
  `result` for a decision); for void append nothing. Never edit or delete. The latest valid
  amendment wins by creation time then numeric comment ID. Keep the original ID, evidence and week.

The digest applies corrections before checking surviving IDs and events. To repair a duplicate,
void each unwanted copy by its exact permalink. Unresolved collisions are excluded: a shared
thread ID, the same decision subject and evidence, or the same finding ID and evidence.
