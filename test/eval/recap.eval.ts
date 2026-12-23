/**
 * Scored eval for the Dice Coach recap. Runs only with RUN_EVAL=1, and calls the API, so it spends money.
 *   RUN_EVAL=1 EVAL_RUNS=10 npm run eval        live: generates, gates, judges, scores
 *   RUN_EVAL=1 EVAL_DRY=1 npm run eval          dry: same pipeline with canned recaps, no API calls
 * EVAL_BUDGET_USD (default 3) caps live spend. The run refuses to start if the worst case is over
 * the cap, and stops before any call that could take spend over it. Results are written to
 * test/eval/results/, which is gitignored.
 */
import Anthropic from '@anthropic-ai/sdk';
import { mkdirSync, writeFileSync } from 'fs';
import path from 'path';

import { cachedSystem } from '@/domain/coach/cache';
import { RECAP_EFFORT, RECAP_MAX_TOKENS, RECAP_MODEL, RECAP_THINKING } from '@/domain/coach/config';

import { runGates, type GateFailure } from './lib/eval-gates';
import { buildJudgePrompt, parseJudgeReply, type JudgeReply } from './lib/eval-judge';
import { Budget, BudgetExceeded, callUsdAtMost, costUsd, MAX_NARRATION_CHARS, type Usage } from './lib/eval-cost';
import { isWrongClaim, runScore, verdict, type RunRecord } from './lib/eval-scoring';

import { FIXTURES, type EvalFixture } from './fixtures';

/** EVAL_FIXTURES=real-july,real-august runs only those fixtures. Unset runs all of them. */
const ONLY =
  process.env.EVAL_FIXTURES?.split(',')
    .map((name) => name.trim())
    .filter(Boolean) ?? null;
const SELECTED = ONLY ? FIXTURES.filter((f) => ONLY.includes(f.name)) : FIXTURES;

/** The judge is a different model tier from the generator, so it is not grading its own style. */
const JUDGE_MODEL = 'claude-opus-5-5';
const JUDGE_ATTEMPTS = 3;

const LIVE = process.env.RUN_EVAL === '1';
const DRY = process.env.EVAL_DRY === '1';
const RUNS = Number(process.env.EVAL_RUNS ?? 10);
// Six dimensions with a quote and a reason each run past 1,000 tokens; a cut-off reply does not parse.
const JUDGE_OUTPUT_CAP = 2000;
/** Spend cap for a live run, in dollars. Raising it is a deliberate setting, agreed with the user first. */
const BUDGET_USD = Number(process.env.EVAL_BUDGET_USD ?? 3);

const DRY_NARRATION: Record<string, string> = {
  'all-sevens': 'Seven came up 36 times against 6.0 expected. That is far outside normal variation for 36 rolls.',
  empty: '0 of 36 rolls so far. The recap starts at 36 rolls.',
  tiny: '5 of 36 rolls so far. The recap starts at 36 rolls.',
  'ordinary-200': 'Nothing stood out in 200 rolls.',
  'cold-six': 'Six did not come up in 93 rolls, against 12.9 expected. Dice are independent, so this is variation.',
};

type Run = {
  fixture: string;
  index: number;
  narration: string;
  gates: GateFailure[];
  judge: JudgeReply | null;
  /** Judge accuracy at or below the wrong-claim line. Always false when the gates failed or in a dry run. */
  wrongClaim: boolean;
  score: number;
};

async function generate(client: Anthropic, fixture: EvalFixture, budget: Budget): Promise<string> {
  budget.require(
    callUsdAtMost(RECAP_MODEL, fixture.systemPrompt + fixture.findingsMessage, RECAP_MAX_TOKENS, { cached: true }),
  );
  // The same call the route makes: same model, settings, system prompt and findings message.
  const response = await client.messages.create({
    model: RECAP_MODEL,
    max_tokens: RECAP_MAX_TOKENS,
    thinking: RECAP_THINKING,
    system: cachedSystem(fixture.systemPrompt),
    messages: [{ role: 'user', content: fixture.findingsMessage }],
    output_config: { effort: RECAP_EFFORT },
  });
  budget.record(costUsd(RECAP_MODEL, response.usage as Usage));
  if (response.stop_reason === 'refusal') return '';
  return response.content
    .flatMap((block) => (block.type === 'text' ? [block.text] : []))
    .join('')
    .trim();
}

/** A judge reply that never parses. The run stops, but its results and the raw replies are still saved. */
class JudgeParseError extends Error {}

async function judge(client: Anthropic, fixture: EvalFixture, narration: string, budget: Budget): Promise<JudgeReply> {
  const prompt = buildJudgePrompt(fixture.findingsMessage, narration);
  const replies: string[] = [];
  for (let attempt = 1; attempt <= JUDGE_ATTEMPTS; attempt++) {
    budget.require(callUsdAtMost(JUDGE_MODEL, prompt, JUDGE_OUTPUT_CAP));
    const response = await client.messages.create({
      model: JUDGE_MODEL,
      max_tokens: JUDGE_OUTPUT_CAP,
      messages: [{ role: 'user', content: prompt }],
      output_config: { effort: 'medium' },
    });
    budget.record(costUsd(JUDGE_MODEL, response.usage as Usage));
    const text = response.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('');
    const parsed = parseJudgeReply(text);
    if (parsed) return parsed;
    replies.push(text);
  }
  // A reply that never parses is a harness problem, not a low score. Keep the raw text so it can be read.
  const last = replies[replies.length - 1] ?? '';
  throw new JudgeParseError(
    `judge reply did not parse for fixture "${fixture.name}" after ${JUDGE_ATTEMPTS} attempts; last reply (${last.length} chars): ${JSON.stringify(last.slice(0, 1200))}`,
  );
}

const describeEval = LIVE ? describe : describe.skip;

describeEval('dice coach recap eval', () => {
  test('meets the pass thresholds on every fixture', async () => {
    if (!DRY && !process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');
    const client = DRY ? null : new Anthropic();
    if (ONLY && SELECTED.length !== ONLY.length) {
      const known = FIXTURES.map((f) => f.name);
      throw new Error(`unknown fixture in EVAL_FIXTURES: ${ONLY.filter((n) => !known.includes(n)).join(', ')}`);
    }

    // Worst case for the whole run, one judge attempt per run and a narration at its longest. Retries
    // are not in this figure; the per-call check below covers them.
    const budget = new Budget(BUDGET_USD);
    if (!DRY) {
      const worstPerRun = (f: EvalFixture) =>
        callUsdAtMost(RECAP_MODEL, f.systemPrompt + f.findingsMessage, RECAP_MAX_TOKENS, { cached: true }) +
        callUsdAtMost(
          JUDGE_MODEL,
          buildJudgePrompt(f.findingsMessage, 'x'.repeat(MAX_NARRATION_CHARS)),
          JUDGE_OUTPUT_CAP,
        );
      const worst = SELECTED.reduce((sum, f) => sum + worstPerRun(f) * RUNS, 0);
      if (worst > BUDGET_USD) {
        throw new Error(
          `worst case for ${SELECTED.length} fixtures x ${RUNS} runs is about $${worst.toFixed(2)}, over the $${BUDGET_USD.toFixed(2)} budget. Lower EVAL_RUNS or EVAL_FIXTURES, or raise EVAL_BUDGET_USD only with the user's approval.`,
        );
      }
      console.log(`live run: worst case about $${worst.toFixed(2)} against a $${BUDGET_USD.toFixed(2)} budget`);
    }

    const runs: Run[] = [];
    let stoppedEarly: string | null = null;
    try {
      for (const fixture of SELECTED) {
        for (let index = 0; index < RUNS; index++) {
          // Dry runs fall back to a generic recap for fixtures without a canned one (the real sessions).
          const narration = DRY
            ? (DRY_NARRATION[fixture.name] ?? `Nothing stood out in ${fixture.report.rollCount} rolls.`)
            : await generate(client!, fixture, budget);
          const gates = runGates(narration, {
            systemPrompt: fixture.systemPrompt,
            userMessage: fixture.findingsMessage,
          });
          const judged = !DRY && gates.length === 0 ? await judge(client!, fixture, narration, budget) : null;
          const score = DRY ? 0 : runScore(gates.length > 0, judged?.scores ?? null);
          const wrongClaim = judged ? isWrongClaim(judged.scores) : false;
          runs.push({ fixture: fixture.name, index, narration, gates, judge: judged, wrongClaim, score });
        }
      }
    } catch (error) {
      // Both stops keep the partial results. Anything else is a real bug and is rethrown.
      if (!(error instanceof BudgetExceeded) && !(error instanceof JudgeParseError)) throw error;
      stoppedEarly = error.message;
    }

    const records = (list: Run[]): RunRecord[] =>
      list.map((r) => ({ score: r.score, gateFailed: r.gates.length > 0, wrongClaim: r.wrongClaim }));
    const byFixture = SELECTED.map((f) => ({
      fixture: f.name,
      // A stop can leave a fixture with no finished runs; it has no verdict then.
      ...(DRY || !runs.some((r) => r.fixture === f.name)
        ? {}
        : verdict(records(runs.filter((r) => r.fixture === f.name)))),
      gateFailures: runs.filter((r) => r.fixture === f.name && r.gates.length > 0).length,
      wrongClaims: runs.filter((r) => r.fixture === f.name && r.wrongClaim).length,
    }));
    const overall = DRY || runs.length === 0 ? null : verdict(records(runs));
    const planned = SELECTED.length * RUNS;

    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const dir = path.join(__dirname, 'results');
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      path.join(dir, `${stamp}${DRY ? '-dry' : ''}.json`),
      JSON.stringify(
        {
          model: RECAP_MODEL,
          judge: JUDGE_MODEL,
          runsPerFixture: RUNS,
          byFixture,
          overall,
          costUsd: DRY ? 0 : Number(budget.spentUsd.toFixed(4)),
          budgetUsd: BUDGET_USD,
          stoppedEarly,
          runs,
        },
        null,
        2,
      ),
    );

    console.log(
      JSON.stringify(
        {
          model: RECAP_MODEL,
          judge: JUDGE_MODEL,
          dry: DRY,
          byFixture,
          overall,
          costUsd: DRY ? 0 : Number(budget.spentUsd.toFixed(4)),
        },
        null,
        2,
      ),
    );
    if (stoppedEarly) throw new Error(`stopped at ${runs.length} of ${planned} runs: ${stoppedEarly}`);

    if (DRY) {
      // Dry runs check the wiring, not the model: the canned recaps are only expected to clear the gates.
      expect(runs.filter((r) => r.gates.length > 0).map((r) => r.fixture)).toEqual([]);
      return;
    }
    expect(overall?.reasons).toEqual([]);
  });
});
