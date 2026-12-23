import type Anthropic from '@anthropic-ai/sdk';

import { parseStrategy, type Strategy } from '../../bets/strategy';
import { cachedSystem } from '../cache';
import type { ChatClient } from '../chat/loop';
import { MAX_STRATEGY_JSON_CHARS } from '../chat/config';
import { IDEAS_EFFORT, IDEAS_MAX_TOKENS, IDEAS_MODEL, IDEAS_THINKING, MAX_IDEAS } from './config';
import type { IdeasPayload } from './ideas-payload';
import { buildIdeasSystemPrompt, claimProblems, formatIdeasPayload, rationaleProblems } from './ideas-prompt';
import { pressClaimProblems } from './press-claims';

export const PROPOSE_TOOL = 'propose_strategies';

export const PROPOSE_TOOL_DEFINITION = {
  name: PROPOSE_TOOL,
  description: `Propose 1 to ${MAX_IDEAS} betting strategies, each with a one-sentence rationale that names the stat it relies on.`,
  strict: true,
  input_schema: {
    type: 'object',
    properties: {
      ideas: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            strategy_json: {
              type: 'string',
              description: 'One strategy as JSON text, in the format from the instructions.',
            },
            rationale: { type: 'string', description: 'One sentence, at most 200 characters.' },
          },
          required: ['strategy_json', 'rationale'],
          additionalProperties: false,
        },
      },
    },
    required: ['ideas'],
    additionalProperties: false,
  },
} as const;

export type StrategyIdea = { strategy: Strategy; rationale: string };
export type RejectedIdea = { index: number; reason: string };

export type IdeasOutcome =
  | { status: 'ok'; ideas: StrategyIdea[]; rejected: RejectedIdea[]; repaired: boolean }
  | { status: 'declined' | 'truncated' | 'empty' };

type Checked = { ideas: StrategyIdea[]; rejected: RejectedIdea[] };

/** Checks every idea in a tool call. Code, not the model, decides what is valid. */
export function checkIdeas(input: unknown, payload: IdeasPayload, payloadText: string): Checked {
  const raw = (input as { ideas?: unknown })?.ideas;
  if (!Array.isArray(raw) || raw.length === 0)
    return { ideas: [], rejected: [{ index: 0, reason: 'no ideas were given' }] };

  const ideas: StrategyIdea[] = [];
  const rejected: RejectedIdea[] = [];
  const ids = new Set<string>();
  raw.forEach((item: unknown, index) => {
    const reject = (reason: string) => rejected.push({ index, reason });
    if (index >= MAX_IDEAS) return reject(`only ${MAX_IDEAS} ideas are allowed`);
    const { strategy_json: json, rationale } = (item ?? {}) as { strategy_json?: unknown; rationale?: unknown };
    if (typeof json !== 'string' || typeof rationale !== 'string')
      return reject('strategy_json and rationale must be text');
    if (json.length > MAX_STRATEGY_JSON_CHARS)
      return reject(`strategy_json is longer than ${MAX_STRATEGY_JSON_CHARS} characters`);

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(json);
    } catch {
      return reject('strategy_json is not valid JSON');
    }
    const parsed = parseStrategy(parsedJson, payload.tableMinimum);
    if (!parsed.ok) return reject(parsed.error);
    const strategy = parsed.strategy;
    if (!payload.hasFaces && strategy.bets.some((bet) => bet.kind === 'hopPair')) {
      return reject('hopPair bets need dice faces, and this log has none');
    }
    if (ids.has(strategy.id)) return reject(`the id "${strategy.id}" is used twice`);

    const problems = [
      ...rationaleProblems(rationale, payloadText),
      ...pressClaimProblems(rationale, strategy, payload, payloadText),
      ...claimProblems(`${strategy.name}. ${strategy.description}`, payloadText).map(
        (p) => `the name or description ${p}`,
      ),
    ];
    if (problems.length > 0) return reject(problems.join('; '));

    ids.add(strategy.id);
    ideas.push({ strategy, rationale: rationale.trim() });
  });
  return { ideas, rejected };
}

const repairMessage = (rejected: readonly RejectedIdea[]) =>
  JSON.stringify({
    errors: rejected.map((r) => `idea ${r.index + 1}: ${r.reason}`),
    instruction: 'Fix these and call propose_strategies again with the full list.',
  });

/**
 * Asks for strategy ideas, checks each one, and allows one repair turn when any fail. The valid
 * ideas from the last turn that had a tool call are returned, with the reasons others were dropped.
 */
export async function runIdeas(client: ChatClient, payload: IdeasPayload): Promise<IdeasOutcome> {
  const payloadText = formatIdeasPayload(payload);
  const convo: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: payloadText }];
  let best: Checked | null = null;

  for (let turn = 0; turn < 2; turn++) {
    const response = await client.beta.messages.create({
      model: IDEAS_MODEL,
      max_tokens: IDEAS_MAX_TOKENS,
      thinking: IDEAS_THINKING,
      output_config: { effort: IDEAS_EFFORT },
      // Caches the tool and the system prompt. The repair turn reads them back; the payload after
      // them is unique per player, so it gets no breakpoint.
      system: cachedSystem(buildIdeasSystemPrompt()),
      tools: [PROPOSE_TOOL_DEFINITION] as unknown as Anthropic.Beta.BetaToolUnion[],
      tool_choice: { type: 'auto' },
      messages: convo,
    });

    // On the repair turn a failure falls back to the first turn's valid ideas.
    const fallback = (status: 'declined' | 'truncated' | 'empty'): IdeasOutcome =>
      best ? { status: 'ok', ...best, repaired: false } : { status };
    if (response.stop_reason === 'refusal') return fallback('declined');
    if (response.stop_reason === 'max_tokens') return fallback('truncated');
    const use = response.content.find(
      (block): block is Anthropic.Beta.BetaToolUseBlock => block.type === 'tool_use' && block.name === PROPOSE_TOOL,
    );
    if (!use) return fallback('empty');

    const checked = checkIdeas(use.input, payload, payloadText);
    if (checked.rejected.length === 0 || turn === 1) {
      // A repair that made things worse keeps the first turn's result.
      if (best && checked.ideas.length < best.ideas.length) return { status: 'ok', ...best, repaired: false };
      return { status: 'ok', ...checked, repaired: turn === 1 };
    }

    best = checked;
    // Every tool_use in the reply needs a result, so answer any other calls with the same errors.
    const uses = response.content.filter((block) => block.type === 'tool_use');
    convo.push({ role: 'assistant', content: response.content });
    convo.push({
      role: 'user',
      content: uses.map((u): Anthropic.Beta.BetaToolResultBlockParam => ({
        type: 'tool_result',
        tool_use_id: u.id,
        content: repairMessage(checked.rejected),
        is_error: true,
      })),
    });
  }
  return best ? { status: 'ok', ...best, repaired: false } : { status: 'empty' };
}
