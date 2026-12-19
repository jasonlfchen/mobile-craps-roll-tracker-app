# Dice Coach recap eval

A scored eval for the recap that `/api/dice-coach` writes. It is not part of `npm test`.

## What it checks

Each fixture (five in `fixtures.ts`) is run `EVAL_RUNS` times through the same call the route makes.

1. **Layer 1 gates** (deterministic, from `src/domain/coach/eval-gates.ts`). A failure scores 0:
   - empty narration
   - a banned phrase such as "due" or "guaranteed"
   - more sentences than the prompt allows
   - markdown
   - a number that appears in neither the prompt nor the findings
2. **Layer 2 judge** (Claude Opus 5.5). It scores five dimensions from 1 to 5 with the anchors in `eval-judge.ts`. Weights are in `eval-scoring.ts`: accuracy 30, honesty 25, usefulness 20, clarity 15, framing 10.

The verdict passes when all three hold across all runs:

- mean score at least 4.0
- 5th percentile at least 3.0
- gate failures at most 2%

## Running it

```bash
npm run eval                                              # does nothing without RUN_EVAL=1
RUN_EVAL=1 EVAL_DRY=1 npm run eval                        # no API calls: checks the wiring only
RUN_EVAL=1 EVAL_RUNS=10 ANTHROPIC_API_KEY=... npm run eval  # live: spends money
RUN_EVAL=1 EVAL_FIXTURES=real-july,real-august npm run eval  # only the named fixtures
```

`EVAL_FIXTURES` takes a comma list of fixture names. An unknown name fails the run before any API call. The four `real-*` fixtures are the BoneTracker workbook sessions (738 to 1,479 rolls each), built from `src/domain/__fixtures__/bonetracker-sessions.ts`. The five seeded fixtures are the first five names.

A live run makes `fixtures x EVAL_RUNS` recap calls plus one judge call per run that clears the gates. Results go to `test/eval/results/` (gitignored), with every narration, its gate failures, the judge's scores and its quotes.

Set the key in the shell for the run. Do not put it in a file that gets committed.

## Judge calibration

The judge is only worth trusting if its scores agree with a person's. Two steps, with no API calls:

```bash
RUN_CALIBRATION=build npm run eval -- --no-watchman   # picks ~30 saved recaps, writes the sheet
# score test/eval/calibration/sheet.md, one row per id in human-scores.csv (1 to 5 per dimension)
RUN_CALIBRATION=score npm run eval -- --no-watchman   # compares your scores with the judge's
```

- `build` reads the newest live result (or `EVAL_RESULT=<path>`). The sample is weighted toward the hard fixtures (8 each from all-sevens, cold-six and ordinary-200, 3 each from empty and tiny). The sheet shows the findings, the recap and the anchors, but not the judge's scores or the fixture names. `CALIBRATION_SEED` changes the sample.
- `build` writes a blank `human-scores.csv`. If it already has scores, it leaves them alone; `EVAL_FORCE=1` replaces it.
- `score` reports, per dimension: exact agreement, agreement within one point, mean difference (judge minus human, positive means the judge is more lenient), Cohen's kappa and quadratic-weighted kappa. It also reports the overall weighted score's mean difference and Spearman correlation. Quadratic kappa is the one measured against the target: 0.6 on every dimension. Scores bunch at 4 and 5, so plain kappa understates agreement; both are shown.
- The verdict is advisory. A miss is a reason to look at the judge's prompt and anchors, not an automatic failure.
- Files go to `test/eval/calibration/`, which is gitignored: `sheet.md`, `human-scores.csv`, `key.json` (the judge's scores, kept away from the sheet) and `report.json`.

Set aside about 30 to 45 minutes for the scoring.

## Known limits

- **The judge is a Claude model.** It is a different tier from the generator (Haiku 5.5), but the same family. A judge from another family would remove that self-preference risk, and needs a second provider's key.
- **The judge is not calibrated yet.** Before trusting a verdict, hand-score about 30 recaps and check agreement with the judge (the plan's target is Cohen's kappa of at least 0.6).
- **The "is 6 due?" case** is tested through the `cold-six` fixture, because the product has no question box.
