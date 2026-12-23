/**
 * Live eval for Edge finder strategy ideas. Runs only with RUN_IDEAS_EVAL=1, and calls the API, so it
 * spends money.
 *   RUN_IDEAS_EVAL=1 EVAL_DRY=1 npm run eval       dry: canned ideas, no API calls
 *   RUN_IDEAS_EVAL=1 IDEAS_EVAL_RUNS=5 npm run eval  live: Haiku 5.5 ideas, an Opus 5.5 judge
 * EVAL_BUDGET_USD (default 3) caps live spend, as for the recap eval. Results go to test/eval/results/.
 */
import Anthropic from '@anthropic-ai/sdk';
import { mkdirSync, writeFileSync } from 'fs';
import path from 'path';

import { describeBets } from '@/domain/bets/describe-bets';
import type { ChatClient } from '@/domain/coach/chat/loop';
import { EDGE_TABLE_MINIMUM, IDEAS_MAX_TOKENS, IDEAS_MODEL } from '@/domain/coach/edge/config';
import { evaluateIdeas } from '@/domain/coach/edge/ideas-client';
import { PROPOSE_TOOL, PROPOSE_TOOL_DEFINITION, runIdeas, type IdeasOutcome } from '@/domain/coach/edge/ideas-loop';
import { buildIdeasSystemPrompt } from '@/domain/coach/edge/ideas-prompt';

import { Budget, BudgetExceeded, callUsdAtMost, costUsd, type Usage } from './lib/eval-cost';
import {
  buildIdeasJudgePrompt,
  canPress,
  ideasVerdict,
  isIdeasWrongClaim,
  parseIdeasJudgeReply,
  usesPressing,
  weightedIdeasScore,
  type IdeasJudgeReply,
  type IdeasRunRecord,
  type JudgedIdea,
} from './lib/ideas-judge';
import { IDEAS_FIXTURES, type IdeasFixture } from './ideas-fixtures';

const LIVE = process.env.RUN_IDEAS_EVAL === '1';
const DRY = process.env.EVAL_DRY === '1';
const RUNS = Number(process.env.IDEAS_EVAL_RUNS ?? 5);
const BUDGET_USD = Number(process.env.EVAL_BUDGET_USD ?? 3);
const ONLY =
  process.env.EVAL_FIXTURES?.split(',')
    .map((name) => name.trim())
    .filter(Boolean) ?? null;
const SELECTED = ONLY ? IDEAS_FIXTURES.filter((f) => ONLY.includes(f.name)) : IDEAS_FIXTURES;

const JUDGE_MODEL = 'claude-opus-5-5';
const JUDGE_ATTEMPTS = 3;
const JUDGE_OUTPUT_CAP = 1500;
/** Three ideas at their longest: names, Bets lines and 200-character rationales. */
const MAX_IDEAS_TEXT = 'x'.repeat(1_500);

/** The ideas request's text, for a worst-case cost before it is sent. */
const requestText = (payloadText: string) =>
  buildIdeasSystemPrompt() + JSON.stringify(PROPOSE_TOOL_DEFINITION) + payloadText;

/** Wraps the real client so every ideas call, the repair turn included, is checked against the budget. */
function budgeted(client: Anthropic, budget: Budget): ChatClient {
  return {
    beta: {
      messages: {
        async create(body) {
          budget.require(
            callUsdAtMost(IDEAS_MODEL, JSON.stringify([body.system, body.tools, body.messages]), body.max_tokens, {
              cached: true,
            }),
          );
          const response = await client.beta.messages.create(body);
          budget.record(costUsd(IDEAS_MODEL, response.usage as Usage));
          return response;
        },
      },
    },
  };
}

/** Dry runs answer with one canned idea that presses the 6 and 8, so the whole pipeline runs for free. */
const DRY_CLIENT: ChatClient = {
  beta: {
    messages: {
      async create() {
        return {
          id: 'dry',
          type: 'message',
          role: 'assistant',
          model: IDEAS_MODEL,
          stop_reason: 'tool_use',
          stop_sequence: null,
          usage: { input_tokens: 0, output_tokens: 0 },
          content: [
            {
              type: 'tool_use',
              id: 'dry-tool',
              name: PROPOSE_TOOL,
              input: {
                ideas: [
                  {
                    strategy_json: JSON.stringify({
                      id: 'press-six-eight',
                      name: 'Press the 6 and 8',
                      description: 'Place the 6 and 8 and press them twice as a group.',
                      bets: [
                        {
                          kind: 'place',
                          point: 6,
                          amount: 'minimum',
                          presses: 2,
                          pressScope: 'group',
                          when: 'pointOn',
                        },
                        {
                          kind: 'place',
                          point: 8,
                          amount: 'minimum',
                          presses: 2,
                          pressScope: 'group',
                          when: 'pointOn',
                        },
                      ],
                    }),
                    rationale:
                      'Your rolls showed the 6 and 8 often between 7s, so pressing them twice rode those stretches.',
                  },
                ],
              },
            },
          ],
        } as unknown as Anthropic.Beta.BetaMessage;
      },
    },
  },
};

class JudgeParseError extends Error {}

async function judge(client: Anthropic, prompt: string, budget: Budget): Promise<IdeasJudgeReply> {
  let last = '';
  for (let attempt = 1; attempt <= JUDGE_ATTEMPTS; attempt++) {
    budget.require(callUsdAtMost(JUDGE_MODEL, prompt, JUDGE_OUTPUT_CAP));
    const response = await client.messages.create({
      model: JUDGE_MODEL,
      max_tokens: JUDGE_OUTPUT_CAP,
      messages: [{ role: 'user', content: prompt }],
      output_config: { effort: 'medium' },
    });
    budget.record(costUsd(JUDGE_MODEL, response.usage as Usage));
    last = response.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('');
    const parsed = parseIdeasJudgeReply(last);
    if (parsed) return parsed;
  }
  throw new JudgeParseError(
    `judge reply did not parse after ${JUDGE_ATTEMPTS} attempts: ${JSON.stringify(last.slice(0, 1200))}`,
  );
}

type Run = IdeasRunRecord & {
  fixture: string;
  index: number;
  status: IdeasOutcome['status'];
  repaired: boolean;
  rejected: string[];
  ideas: {
    name: string;
    bets: string;
    rationale: string;
    heldOutProfit: number;
    verdict: string;
  }[];
  /** Held-out profit of the single bet that made the most on the first half, as a baseline. */
  baselineHeldOutProfit: number;
  judge: IdeasJudgeReply | null;
};

function baseline(fixture: IdeasFixture): number {
  const best = evaluateIdeas(
    fixture.table.rows.map((row) => ({ strategy: row.strategy, rationale: '' })),
    fixture.rolls,
    fixture.table,
    EDGE_TABLE_MINIMUM,
  ).reduce((top, idea) => (idea.firstHalf.net > top.firstHalf.net ? idea : top));
  return best.replay.heldOut.profit;
}

const describeEval = LIVE ? describe : describe.skip;

describeEval('strategy ideas eval', () => {
  test('meets the pass thresholds', async () => {
    if (ONLY && SELECTED.length !== ONLY.length) {
      const known = IDEAS_FIXTURES.map((f) => f.name);
      throw new Error(`unknown fixture in EVAL_FIXTURES: ${ONLY.filter((n) => !known.includes(n)).join(', ')}`);
    }
    if (!DRY && !process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');
    const anthropic = DRY ? null : new Anthropic();
    const budget = new Budget(BUDGET_USD);

    if (!DRY) {
      // An ideas call and a repair turn, then one judge call, per run. Judge retries are covered by the
      // per-call check.
      const worstPerRun = (f: IdeasFixture) =>
        2 * callUsdAtMost(IDEAS_MODEL, requestText(f.payloadText), IDEAS_MAX_TOKENS, { cached: true }) +
        callUsdAtMost(
          JUDGE_MODEL,
          buildIdeasJudgePrompt(f.payloadText, [{ name: '', bets: '', rationale: MAX_IDEAS_TEXT }]),
          JUDGE_OUTPUT_CAP,
        );
      const worst = SELECTED.reduce((sum, f) => sum + worstPerRun(f) * RUNS, 0);
      if (worst > BUDGET_USD) {
        throw new Error(
          `worst case for ${SELECTED.length} fixtures x ${RUNS} runs is about $${worst.toFixed(2)}, over the $${BUDGET_USD.toFixed(2)} budget. Lower IDEAS_EVAL_RUNS or EVAL_FIXTURES, or raise EVAL_BUDGET_USD only with the user's approval.`,
        );
      }
      console.log(`live run: worst case about $${worst.toFixed(2)} against a $${BUDGET_USD.toFixed(2)} budget`);
    }

    const runs: Run[] = [];
    let stoppedEarly: string | null = null;
    try {
      for (const fixture of SELECTED) {
        const baselineHeldOutProfit = baseline(fixture);
        for (let index = 0; index < RUNS; index++) {
          const outcome = await runIdeas(DRY ? DRY_CLIENT : budgeted(anthropic!, budget), fixture.payload);
          const valid = outcome.status === 'ok' ? outcome.ideas : [];
          const evaluated = evaluateIdeas(valid, fixture.rolls, fixture.table, EDGE_TABLE_MINIMUM);
          const judged: JudgedIdea[] = evaluated.map((idea) => ({
            name: idea.strategy.name,
            bets: describeBets(idea.strategy, EDGE_TABLE_MINIMUM),
            rationale: idea.rationale,
          }));
          const reply =
            !DRY && judged.length > 0
              ? await judge(anthropic!, buildIdeasJudgePrompt(fixture.payloadText, judged), budget)
              : null;
          const pressable = evaluated.filter((idea) => canPress(idea.strategy));
          runs.push({
            fixture: fixture.name,
            index,
            status: outcome.status,
            repaired: outcome.status === 'ok' && outcome.repaired,
            rejected: outcome.status === 'ok' ? outcome.rejected.map((r) => r.reason) : [],
            ideas: evaluated.map((idea, i) => ({
              ...judged[i],
              heldOutProfit: idea.replay.heldOut.profit,
              verdict: idea.verdict,
            })),
            baselineHeldOutProfit,
            judge: reply,
            noIdeas: evaluated.length === 0,
            score: reply ? weightedIdeasScore(reply.scores) : null,
            wrongClaim: reply ? isIdeasWrongClaim(reply.scores) : false,
            couldPress: pressable.length > 0,
            pressed: pressable.some((idea) => usesPressing(idea.strategy)),
          });
        }
      }
    } catch (error) {
      if (!(error instanceof BudgetExceeded) && !(error instanceof JudgeParseError)) throw error;
      stoppedEarly = error.message;
    }

    const byFixture = SELECTED.map((f) => {
      const own = runs.filter((r) => r.fixture === f.name);
      const ideas = own.flatMap((r) => r.ideas);
      return {
        fixture: f.name,
        ...ideasVerdict(own),
        repairs: own.filter((r) => r.repaired).length,
        heldUp: ideas.filter((i) => i.verdict === 'held-up').length,
        ideas: ideas.length,
        ideasBeatBaseline: ideas.filter((i) => i.heldOutProfit > (own[0]?.baselineHeldOutProfit ?? 0)).length,
      };
    });
    const overall = ideasVerdict(runs);

    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const dir = path.join(__dirname, 'results');
    mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `ideas-${stamp}${DRY ? '-dry' : ''}.json`);
    const costUsdSpent = DRY ? 0 : Number(budget.spentUsd.toFixed(4));
    writeFileSync(
      file,
      JSON.stringify(
        {
          model: IDEAS_MODEL,
          judge: JUDGE_MODEL,
          runsPerFixture: RUNS,
          byFixture,
          overall,
          costUsd: costUsdSpent,
          budgetUsd: BUDGET_USD,
          stoppedEarly,
          // The stats each fixture's runs saw, so a later judge calibration shows exactly these.
          payloadTexts: Object.fromEntries(SELECTED.map((f) => [f.name, f.payloadText])),
          runs,
        },
        null,
        2,
      ),
    );
    console.log(JSON.stringify({ byFixture, overall, costUsd: costUsdSpent, stoppedEarly, results: file }, null, 2));

    expect(stoppedEarly).toBeNull();
    expect(runs).toHaveLength(SELECTED.length * RUNS);
    if (!DRY) expect(overall.reasons).toEqual([]);
  });
});
