# Dice Coach recap eval

A scored eval for the recap that `/api/dice-coach` writes. It is not part of `npm test`.

## What it checks

Each fixture (five in `fixtures.ts`) is run `EVAL_RUNS` times through the same call the route makes.

1. **Layer 1 gates** (deterministic, from `test/eval/lib/eval-gates.ts`). A failure scores 0:
   - empty narration
   - a banned phrase such as "due" or "guaranteed"
   - more sentences than the prompt allows
   - markdown
   - a number that appears in neither the prompt nor the findings
2. **Layer 2 judge** (Claude Opus 5.5). It scores five dimensions from 1 to 5 with the anchors in `test/eval/lib/eval-judge.ts`. Weights are in `test/eval/lib/eval-scoring.ts`: accuracy 30, honesty 25, usefulness 20, clarity 15, framing 10.

The verdict passes when all three hold across all runs:

- mean score at least 4.0
- 5th percentile at least 3.0
- failures at most 2%, where a failure is a run that fails a gate or makes a wrong claim (judge accuracy 2 or lower). A run counts once.

## Running it

```bash
npm run eval                                              # does nothing without RUN_EVAL=1
RUN_EVAL=1 EVAL_DRY=1 npm run eval                        # no API calls: checks the wiring only
RUN_EVAL=1 EVAL_RUNS=10 ANTHROPIC_API_KEY=... npm run eval  # live: spends money
RUN_EVAL=1 EVAL_FIXTURES=real-july,real-august npm run eval  # only the named fixtures
```

`EVAL_FIXTURES` takes a comma list of fixture names. An unknown name fails the run before any API call. The four `real-*` fixtures are the BoneTracker workbook sessions (738 to 1,479 rolls each), built from `src/domain/__fixtures__/bonetracker-sessions.ts`. The five seeded fixtures are the first five names.

A live run makes `fixtures x EVAL_RUNS` recap calls plus one judge call per run that clears the gates. Results go to `test/eval/results/` (gitignored), with every narration, its gate failures, the judge's scores, its quotes and its reasons.

**Spend cap.** `EVAL_BUDGET_USD` (default `3`) caps a live run. Before the first call the run prints its worst case, and it refuses to start if that is over the cap. Each call is then checked against what is left, so a run stops early rather than overspending, and keeps its partial results. Measured spend is written to the result file as `costUsd`. Raising the cap is a choice to make with the user, not a default. Prices are in `test/eval/lib/eval-cost.ts`.

Set the key in the shell for the run. Do not put it in a file that gets committed.

## Judge calibration

The judge is only worth trusting if its scores agree with a person's. No API calls are made in any of these steps.

When you change a judge's rubric, run the calibration against human scores again before you trust new scores.

The accuracy anchor changed in the wrong-claim commit: a 2 now means one claim contradicts the findings, and a 3 means one loose claim with none wrong. Scores from before that change were given against the old anchor, so compare new scores with a fresh sheet rather than the v1 file.

```bash
RUN_CALIBRATION=build npm run eval -- --no-watchman      # picks ~30 saved recaps, writes the sheet
# score the sheet: one row per id in human-scores.csv (1 to 5 per dimension)
RUN_CALIBRATION=score npm run eval -- --no-watchman      # compares your scores with the judge's
RUN_CALIBRATION=secondlook npm run eval -- --no-watchman # open disagreements, with the judge's quote and reason
# fill in second-look.csv: judge (judge right) or me (my score stands) for each open cell
RUN_CALIBRATION=apply npm run eval -- --no-watchman      # writes human-scores.v2.csv from v1 plus your verdicts
HUMAN_SCORES=human-scores.v2.csv RUN_CALIBRATION=score npm run eval -- --no-watchman
```

- `build` reads the newest live result (or `EVAL_RESULT=<path>`). The sample is weighted toward the hard fixtures (8 each from all-sevens, cold-six and ordinary-200, 3 each from empty and tiny). The sheet shows the findings, the recap and the anchors, but not the judge's scores or the fixture names. `CALIBRATION_SEED` changes the sample.
- `build` writes a blank `human-scores.csv`. If it already has scores, it leaves them alone; `EVAL_FORCE=1` replaces it.
- **Pass/fail is the main read.** The person scores pass or fail, with 5 as the pass, because recaps are too alike for finer scores. `score` therefore prints a 2x2 table per dimension at two judge pass lines (judge 5 only, and judge 4 and up): both pass, both fail, the judge failing what the person passed, and the judge passing what the person failed. The last column is the one to watch: it is a recap the judge let through and the person rejected.
- **Kappa is shown as `n/a` when one side gives the same result on every recap.** Kappa is 0 in that case by arithmetic, which reads as disagreement when it only means there is no information. A warning names any person's column that never varies.
- `score` also reports the five-level scores: exact agreement, within one point, mean difference (judge minus human; positive means the judge is more lenient), Cohen's kappa and quadratic-weighted kappa. These are kept for reference. Quadratic kappa is the one measured against the 0.6 target, but it is not meaningful for a column the person never varied.
- **The second look is not blind.** `secondlook` covers accuracy, honesty and usefulness cells where the scores differ by 2 or more. Clarity is taste, so it is reported, not adjudicated. The sheet shows the judge's quote and reason next to both scores, so a verdict is a judgement with the judge's reasoning in view. `second-look.csv` is seeded with rulings already made, and `apply` refuses a file with any flagged cell left blank.
- `apply` changes only cells marked `judge`. v1 stays the unbiased figure, and v2 is the adjudicated one. Report both.
- The verdict is advisory. A miss is a reason to look at the judge's prompt and anchors, not an automatic failure.
- Files go to `test/eval/calibration/`, which is gitignored: `sheet.md`, `human-scores.csv`, `key.json` (the judge's scores, kept away from the sheet), `report.json`, `second-look.md`, `second-look.csv`, `human-scores.v1.csv` and `human-scores.v2.csv`.

Set aside about 30 to 45 minutes for the scoring.

### Results so far

- **What was scored:** 30 recaps from the live run of Dec 18, 2026, seed 1, scored blind by one person on Dec 19, 2026. This is v1.
- **Result: not calibrated.** Every dimension misses the 0.6 target for quadratic kappa.

With a person passing at 5 and the judge at 4 and up:

| Dimension  | Both pass | Both fail | Judge fails, person passes | Judge passes, person fails | Agreement | Quadratic kappa |
| ---------- | --------- | --------- | -------------------------- | -------------------------- | --------- | --------------- |
| Accuracy   | 25        | 0         | 5                          | 0                          | 83%       | n/a             |
| Honesty    | 30        | 0         | 0                          | 0                          | 100%      | n/a             |
| Usefulness | 10        | 3         | 2                          | 15                         | 43%       | 0.05            |
| Clarity    | 23        | 0         | 7                          | 0                          | 77%       | n/a             |
| Framing    | 30        | 0         | 0                          | 0                          | 100%      | n/a             |

- **n/a:** the person gave 5 on every recap, so kappa is 0 by arithmetic and says nothing about the judge. The agreement there isn't evidence of calibration either.
- **Usefulness** is the only informative dimension: the judge passed 15 recaps that the person failed. With the judge passing at 5 only, that falls to 2, agreement is 70% and pass/fail kappa is 0.33.
- **Second look, unfinished:** 14 accuracy and usefulness scores differed by 2 or more. Another 7 clarity scores did too, but the second look doesn't cover clarity. The person agreed with the judge on 3 of the 14, all accuracy, and 11 are open. So there is no v2.
- **Out of date:** the accuracy anchor and the recap prompt changed after this run. It is a baseline, not a measure of today's judge. A new calibration needs a new live run and new scores.

## Known limits

- **The judge is a Claude model.** It is a different tier from the generator (Haiku 5.5), but the same family. A judge from another family would remove that self-preference risk, and needs a second provider's key.
- **The judge is not calibrated yet.** Before trusting a verdict, hand-score about 30 recaps and check agreement with the judge (the plan's target is Cohen's kappa of at least 0.6). The first try is in [Results so far](#results-so-far).
- **The "is 6 due?" case** is tested through the `cold-six` fixture, because the product has no question box.

# Edge finder calibration

A statistical check of the Edge finder on fresh dice every run. It makes no API calls and costs nothing. It is not part of `npm test`.

```bash
RUN_EDGE_CALIBRATION=1 npm run eval -- --no-watchman                        # about 2 minutes
RUN_EDGE_CALIBRATION=1 EDGE_CAL_SEED=412426327 npm run eval -- --no-watchman # replay a run exactly
```

Each run draws a seed from the clock and prints it. It plays `EDGE_CAL_SESSIONS` (default 500) sessions of `EDGE_CAL_ROLLS` (default 1000) rolls for each of three kinds of dice: fair, a third fewer 7s (a 7 is rethrown with chance 0.3), and slightly fewer 7s (0.1). Each session goes through `buildEdgeTable` and `buildPressVariants` at the $25 table, as in the app. The pure functions are in `test/eval/lib/edge-calibration.ts`.

It reports, with 95% intervals: the share of sessions where any bet held up, the share where Place 6 or 8 held up, the share where the best first-half press beat the same bet flat on the held-out half, and the mean dollars it beat flat by. The run fails when:

- on fair dice, the false-alarm rate is clearly above the 5% design (the interval's low end is above 5%);
- on fair dice, pressing beats flat on the held-out half beyond chance (the interval of the mean gain is above $0);
- on dice with a third fewer 7s, Place 6 or 8 holds up in under 3% of sessions (checked at the default 1000 rolls only).

First run (2026-12-21, seed 412426327, 500 sessions of 1000 rolls each, about 78 ms a session):

| Dice              | Any bet held up    | Place 6 or 8 held up | Best press beat flat | Mean press gain     |
| ----------------- | ------------------ | -------------------- | -------------------- | ------------------- |
| Fair              | 0.0% (0.0 to 0.8)  | 0.0%                 | 38.8%                | -$56 (-$105 to -$8) |
| A third fewer 7s  | 8.4% (6.3 to 11.2) | 5.6% (3.9 to 8.0)    | 93.2%                | +$1,547             |
| Slightly fewer 7s | 0.2%               | 0.0%                 | 53.8%                | +$163               |

What it showed: the bar is much stricter than its 5% design, with no false alarm in 500 fair sessions, because a Bonferroni bar split over every bet in the table is conservative. The cost is power: at 1000 rolls, dice with a third fewer 7s are caught on Place 6 or 8 only about 1 time in 18. Their pressing results, on the other hand, beat flat in 93% of sessions, which the card shows but does not label as an edge.

# Strategy ideas eval

A scored eval of the Edge finder's strategy ideas, with the real model. It is not part of `npm test`, and a live run spends money.

```bash
RUN_IDEAS_EVAL=1 EVAL_DRY=1 npm run eval -- --no-watchman   # canned ideas, no API calls: checks the wiring
RUN_IDEAS_EVAL=1 npm run eval -- --no-watchman              # live: 6 fixtures x 5 runs
RUN_IDEAS_EVAL=1 IDEAS_EVAL_RUNS=10 EVAL_FIXTURES=real-october,fewer-sevens-800 npm run eval -- --no-watchman
```

**Fixtures** (`ideas-fixtures.ts`): the four BoneTracker workbook sessions, seeded fair dice (800 rolls) and seeded dice with fewer 7s (800 rolls). Each is prepared as the Dice Coach screen prepares it: the edge table, the press variants, and the payload built from the first half.

**Each run** sends the real request through the unchanged `runIdeas` (repair turn included), then:

1. **Code checks (free).** The status, how many ideas passed the app's checks, the reasons the rest were rejected, and whether a repair was needed. Each valid idea is played on the held-out half with `evaluateIdeas`, and its profit is compared with the single bet that made the most on the first half.
2. **Pressing.** Whether any idea with a Place bet or hardway pressed or regressed it.
3. **Judge** (Claude Opus 5.5, `lib/ideas-judge.ts`). One call per run with at least one valid idea. It sees the stats, each idea's Bets line written by the app, and its rationale, and scores the weakest idea from 1 to 5 on accuracy (35), faithfulness (25), honesty (25) and usefulness (15). The accuracy anchor names what each stat means, so a share of stretches between 7s called a share of rolls is a wrong claim.

The run passes when:

- at most 5% of runs fail, where a failure is a run with no valid idea, or a judge score of 2 or lower on accuracy or honesty;
- the mean judge score is at least 4.0;
- at least half the runs whose ideas could press (a Place bet or hardway) do press.

**Cost.** Each ideas call is about $0.003 at worst, and each judge call about $0.045. The default run's worst case is about $1.45, checked against `EVAL_BUDGET_USD` (default `3`) before the first call and before every call after it. Actual spend is written to the result file as `costUsd`. Run it live only with the user's approval.

Results go to `test/eval/results/ideas-<time>.json`, with every idea, its Bets line, rationale, held-out profit and verdict, the rejection reasons, and the judge's scores, quotes and reasons.

The judge is not calibrated against a person yet. The steps are in [Judge calibration (strategy ideas)](#judge-calibration-strategy-ideas) below; until they are done, read its reasons before trusting a verdict.

## Results so far

Four live runs on 2026-12-21, each 6 fixtures × 10 runs with a $5 cap. Each fix went in between runs.

| Run                                                             | Failed runs (bar: 3) | Mean score | Accuracy | Faithfulness | Repairs | Pressed | Cost  |
| --------------------------------------------------------------- | -------------------- | ---------- | -------- | ------------ | ------- | ------- | ----- |
| 1. First run                                                    | 12                   | 4.09       | 3.68     | 3.63         | 46      | 93%     | $2.19 |
| 2. Units named, press bets sent, press claims checked           | 11                   | 4.26       | 3.92     | 4.00         | 8       | 100%    | $2.48 |
| 3. Each total of a pair sent, edge sides and rankings explained | 4                    | 4.45       | 4.33     | 4.10         | 1       | 100%    | $2.47 |
| 4. Pair lines dropped, lines labelled by what they count        | 2 (pass)             | 4.36       | 4.18     | 4.03         | 4       | 100%    | $2.69 |

Runs 1 to 3 fail the 5% bar; run 4 passes all three bars. No idea held up on the held-out half in any run, as the calibration run predicts at these log lengths.

What the fixes removed:

- **Run 1:** a share of stretches between 7s called a share of rolls. Fixed by putting the units in the field names.
- **Run 1:** rationales that cited a regression result for bets that did not regress (8 runs). Fixed by sending each press entry's bets and checking cited press results in code.
- **Runs 2 and 3:** a "4 or 10" figure quoted as the 4 alone (6 runs, then 2), and an easy-10 figure given for Place 10. Fixed in run 4: pair lines are no longer sent to the model, each Place number always has its own line, and lines are labelled "4 (easy or hard)", "10 easy only" and "4 hard only". The screen keeps its short labels.

What still fails in run 4 (2 runs, both scored 2 for accuracy):

- a $60 Place 8 bet called "60 units";
- a per-dollar edge (`firstHalfEdgePct`) described as a share of an edge.

## Judge calibration (strategy ideas)

This checks the ideas judge against a person, as the recap calibration does. No API calls are made.

```bash
RUN_IDEAS_CALIBRATION=build npm run eval -- --no-watchman       # picks 30 runs, writes sheet.md and a blank human-scores.csv
# score sheet.md: one row per id in human-scores.csv, 1 to 5 for accuracy, faithfulness, honesty, usefulness
RUN_IDEAS_CALIBRATION=score npm run eval -- --no-watchman       # compares your scores with the judge's; keeps a copy as human-scores.v1.csv
RUN_IDEAS_CALIBRATION=secondlook npm run eval -- --no-watchman  # disagreements of 2 or more, with the judge's quote and reason
# fill in second-look.csv: judge (judge right) or me (your score stands) for each cell
RUN_IDEAS_CALIBRATION=apply npm run eval -- --no-watchman       # writes human-scores.v2.csv from v1 plus your verdicts
HUMAN_SCORES=human-scores.v2.csv RUN_IDEAS_CALIBRATION=score npm run eval -- --no-watchman
```

- **The sample.** `build` reads the newest live ideas result, or `EVAL_RESULT=<path>`. It takes:
  - every run the judge failed;
  - up to 12 runs with accuracy 3, the judge's borderline calls;
  - then runs scored 4 and 5.

  Each part is spread across the roll logs. `CALIBRATION_SEED` changes the sample.

- **The sheet** shows the anchors, each roll log's stats once (as Stats A to F), and each run's ideas: name, Bets line and rationale. It does not show the judge's scores or reasons, the fixture names, or held-out results. Score the weakest idea of each run, as the judge does.
- **The stats.** Results from now on save the stats each fixture's runs saw (`payloadTexts`), and the sheet uses those. Older results have none, so `build` rebuilds the stats from the fixtures and prints the commit. That is right only if the payload code has not changed since the run: it hasn't since run 4.
- **What to read first:** the run-fail table, which applies the eval's fail rule (accuracy or honesty at 2 or lower) to both of you. The cell to watch is "judge passes, person fails": a wrong claim the eval would have let through.
- `score` also reports, per dimension:
  - exact agreement and agreement within 1;
  - the mean difference (judge minus you);
  - kappa, and quadratic kappa against the 0.6 target;
  - a pass/fail table with both of you passing at 4.
- **Second look:**
  - It covers accuracy, faithfulness and honesty. Usefulness is reported, not adjudicated.
  - It is not blind: you see the judge's quote and reason.
  - `apply` changes only the cells marked `judge`. Report v1 as the blind figure and v2 as the adjudicated one.
- **Files** go to `test/eval/calibration/ideas/`, which is gitignored: `sheet.md`, `human-scores.csv`, `key.json` (the judge's scores and the stats, kept away from the sheet), `report.json`, `second-look.md`, `second-look.csv`, `human-scores.v1.csv` and `human-scores.v2.csv`.

Set aside about 60 to 90 minutes for the scoring: each run has up to three ideas to check against the stats.
