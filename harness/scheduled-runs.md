# Harness: scheduled runs

What may start without the owner. The phases in `harness/AGENTS.md` are separate: they say
what agents may do and merge. A scheduled run is held to both, and the stricter one wins.

## Steps

Each step includes the ones before it.

| Step                      | What a scheduled run may do                                                                                                                                                                                                                  |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Report                 | Read, and report to the owner. Write only its own reports and history, outside the repo                                                                                                                                                      |
| 2. Keep the board current | Open and update issues and their board fields                                                                                                                                                                                                |
| 3. Plan and build         | Hand work to the planner and builder, up to a pull request. Remove merged or abandoned branches and worktrees that the harness made; each agent removes only its own. Work that needs a device stops before the push and waits for the owner |
| 4. Use the devices        | Run the UI suites, under the device rules                                                                                                                                                                                                    |

No step allows a paid live eval. That needs the owner's monthly cap and, as the root
`AGENTS.md` says, his OK for each run.

## Loops

How often a loop runs and what it runs after come from `docs/harness-architecture.html`.
"Primary" is the always-on machine. Until #47 is done, this Mac does its work.

| Loop                        | How often             | Runs after               | Machine                 | Steps                                               | Now                            | Ticket        |
| --------------------------- | --------------------- | ------------------------ | ----------------------- | --------------------------------------------------- | ------------------------------ | ------------- |
| Security loop               | Mon and Thu           | -                        | Primary                 | 1 reports, 2 opens issues, 3 hands off fixes        | 1                              | #37, then #38 |
| Weekly digest               | Sunday                | Cleanup, once that is on | Primary                 | 1                                                   | 1                              | #37           |
| Trend store and cost ledger | Every run             | The run it measures      | Primary                 | 1                                                   | off                            | #44           |
| Alert check                 | Every merge           | The merge                | Primary                 | 1                                                   | 1, part of the security report | #43           |
| Upstream watcher            | Sunday, in the digest | -                        | Primary                 | 1                                                   | off                            | #45           |
| Branch and worktree cleanup | Sunday                | -                        | Primary                 | 1 lists, 3 deletes                                  | off                            | #42           |
| Refactor audit              | Wednesday             | -                        | Primary                 | 3, or 4 for UI code                                 | off                            | #41           |
| Flake triage                | Friday                | The week's UI runs       | Primary, Mac for reruns | 1 reports, 2 opens issues, 4 reruns on a device     | 1                              | #39           |
| Dependency upgrades         | Saturday              | -                        | Mac                     | 4                                                   | off                            | #40           |
| Live eval                   | Nightly               | -                        | Not set                 | None: needs the cap and the owner's OK for each run | off                            | #46           |

The alert check has no job of its own. Each security report looks at all merges so far, so an alert
that stayed open shows up about 4 days after the merge at the latest, if the report runs on time.

Flake triage can run more often if the suite grows. A known problem test doesn't wait for it.
A failure is worth an issue if the same error on the same platform hit two or more jobs, or if
a test failed outright or failed in two or more jobs. A pass on a retry counts as a failed try.
A job with no result doesn't count.

Already running on GitHub: the eval dry run on every pull request, the nightly UI run, and
Dependabot's weekly update pull requests, which skip Expo, React and React Native packages.

## Rules

- Only the owner moves a loop's step, by merging a change to the "Now" column.
- Each loop needs its own approved plan, which says what stops it from doing more.
- There is no scheduling agent. Hermes's scheduler starts the scripts in step 1 and the
  orchestrator from step 2. One machine per repo starts the loops.
- A report never goes anywhere public. An unfixed weakness in the app follows "The board is
  public" in `harness/AGENTS.md`.

## Moving a loop up

Each loop is judged alone. The owner can change these numbers at any time.

- **To 2:** four weeks in which at most one report didn't arrive, with the reason known, and
  a weekly check against GitHub found nothing missing or wrong. Late because the Mac was
  asleep still counts as arrived.
- **To 3:** four weeks with no duplicate issue, no wrong close and nothing private posted.
- **To 4:** five of its pull requests merged, none of them bad in the change record.
- **Starting above step 1:** three clean runs started by hand first.

## Moving a loop back

Pause the loop and tell the owner at once if it does something its step doesn't allow, or
makes a private finding public. Also tell him if two of its runs in a row are missing or
wrong. He decides whether it goes back a step. Its count then starts again.
