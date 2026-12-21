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

## Known limits

- **The judge is a Claude model.** It is a different tier from the generator (Haiku 5.5), but the same family. A judge from another family would remove that self-preference risk, and needs a second provider's key.
- **The judge is not calibrated yet.** Before trusting a verdict, hand-score about 30 recaps and check agreement with the judge (the plan's target is Cohen's kappa of at least 0.6).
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
