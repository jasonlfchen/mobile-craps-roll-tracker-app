# Harness: change record

How merged pull requests turned out. The orchestrator reads this file at every run,
before it adds or changes a row at any other time, and before it judges how a pull
request turned out. Whenever one turns out bad, even if its kind is "none" or its row
must not change yet, also read "Moving down" in `harness/merge-rules.md`: it takes effect
at once.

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
  turns bad, read "Moving to phase 4" in `harness/merge-rules.md`. In phase 4, a bad one
  stops merging: read "Moving back to phase 3" there.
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
