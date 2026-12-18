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
```

A live run makes `fixtures x EVAL_RUNS` recap calls plus one judge call per run that clears the gates. Results go to `test/eval/results/` (gitignored), with every narration, its gate failures, the judge's scores and its quotes.

Set the key in the shell for the run. Do not put it in a file that gets committed.

## Known limits

- **The judge is a Claude model.** It is a different tier from the generator (Haiku 5.5), but the same family. A judge from another family would remove that self-preference risk, and needs a second provider's key.
- **The judge is not calibrated yet.** Before trusting a verdict, hand-score about 30 recaps and check agreement with the judge (the plan's target is Cohen's kappa of at least 0.6).
- **The "is 6 due?" case** is tested through the `cold-six` fixture, because the product has no question box.
