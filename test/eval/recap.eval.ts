/**
 * Scored eval for the Dice Coach recap. Runs only with RUN_EVAL=1, and calls the API, so it spends money.
 *   RUN_EVAL=1 EVAL_RUNS=10 npm run eval        live: generates, gates, judges, scores
 *   RUN_EVAL=1 EVAL_DRY=1 npm run eval          dry: same pipeline with canned recaps, no API calls
 * Results are written to test/eval/results/, which is gitignored.
 */
import Anthropic from '@anthropic-ai/sdk';
import { mkdirSync, writeFileSync } from 'fs';
import path from 'path';

import { RECAP_EFFORT, RECAP_MAX_TOKENS, RECAP_MODEL, RECAP_THINKING } from '@/domain/coach/config';
import { runGates, type GateFailure } from '@/domain/coach/eval-gates';
import { buildJudgePrompt, parseJudgeReply, type JudgeReply } from '@/domain/coach/eval-judge';
import { runScore, verdict, type RunRecord } from '@/domain/coach/eval-scoring';

import { FIXTURES, type EvalFixture } from './fixtures';

/** EVAL_FIXTURES=real-july,real-august runs only those fixtures. Unset runs all of them. */
const ONLY = process.env.EVAL_FIXTURES?.split(',').map((name) => name.trim()).filter(Boolean) ?? null;
const SELECTED = ONLY ? FIXTURES.filter((f) => ONLY.includes(f.name)) : FIXTURES;

/** The judge is a different model tier from the generator, so it is not grading its own style. */
const JUDGE_MODEL = 'claude-opus-5-5';
const JUDGE_ATTEMPTS = 3;

const LIVE = process.env.RUN_EVAL === '1';
const DRY = process.env.EVAL_DRY === '1';
const RUNS = Number(process.env.EVAL_RUNS ?? 10);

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
  score: number;
};

async function generate(client: Anthropic, fixture: EvalFixture): Promise<string> {
  // The same call the route makes: same model, settings, system prompt and findings message.
  const response = await client.messages.create({
    model: RECAP_MODEL,
    max_tokens: RECAP_MAX_TOKENS,
    thinking: RECAP_THINKING,
    system: fixture.systemPrompt,
    messages: [{ role: 'user', content: fixture.findingsMessage }],
    output_config: { effort: RECAP_EFFORT },
  });
  if (response.stop_reason === 'refusal') return '';
  return response.content
    .flatMap((block) => (block.type === 'text' ? [block.text] : []))
    .join('')
    .trim();
}

async function judge(client: Anthropic, fixture: EvalFixture, narration: string): Promise<JudgeReply> {
  const prompt = buildJudgePrompt(fixture.findingsMessage, narration);
  for (let attempt = 1; attempt <= JUDGE_ATTEMPTS; attempt++) {
    const response = await client.messages.create({
      model: JUDGE_MODEL,
      max_tokens: 1000,
      messages: [{ role: 'user', content: prompt }],
      output_config: { effort: 'medium' },
    });
    const text = response.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('');
    const parsed = parseJudgeReply(text);
    if (parsed) return parsed;
  }
  // A reply that never parses is a problem with the harness, not a low score, so stop loudly.
  throw new Error(`judge reply did not parse for fixture "${fixture.name}" after ${JUDGE_ATTEMPTS} attempts`);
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

    const runs: Run[] = [];
    for (const fixture of SELECTED) {
      for (let index = 0; index < RUNS; index++) {
        // Dry runs fall back to a generic recap for fixtures without a canned one (the real sessions).
        const narration = DRY
          ? (DRY_NARRATION[fixture.name] ?? `Nothing stood out in ${fixture.report.rollCount} rolls.`)
          : await generate(client!, fixture);
        const gates = runGates(narration, { systemPrompt: fixture.systemPrompt, userMessage: fixture.findingsMessage });
        const judged = !DRY && gates.length === 0 ? await judge(client!, fixture, narration) : null;
        const score = DRY ? 0 : runScore(gates.length > 0, judged?.scores ?? null);
        runs.push({ fixture: fixture.name, index, narration, gates, judge: judged, score });
      }
    }

    const records = (list: Run[]): RunRecord[] => list.map((r) => ({ score: r.score, gateFailed: r.gates.length > 0 }));
    const byFixture = SELECTED.map((f) => ({
      fixture: f.name,
      ...(DRY ? {} : verdict(records(runs.filter((r) => r.fixture === f.name)))),
      gateFailures: runs.filter((r) => r.fixture === f.name && r.gates.length > 0).length,
    }));
    const overall = DRY ? null : verdict(records(runs));

    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const dir = path.join(__dirname, 'results');
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      path.join(dir, `${stamp}${DRY ? '-dry' : ''}.json`),
      JSON.stringify(
        { model: RECAP_MODEL, judge: JUDGE_MODEL, runsPerFixture: RUNS, byFixture, overall, runs },
        null,
        2,
      ),
    );

    console.log(JSON.stringify({ model: RECAP_MODEL, judge: JUDGE_MODEL, dry: DRY, byFixture, overall }, null, 2));

    if (DRY) {
      // Dry runs check the wiring, not the model: the canned recaps are only expected to clear the gates.
      expect(runs.filter((r) => r.gates.length > 0).map((r) => r.fixture)).toEqual([]);
      return;
    }
    expect(overall?.reasons).toEqual([]);
  });
});
