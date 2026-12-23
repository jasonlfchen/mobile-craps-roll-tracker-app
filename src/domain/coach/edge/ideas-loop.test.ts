import type Anthropic from '@anthropic-ai/sdk';

import type { ChatClient } from '../chat/loop';
import { IDEAS_MODEL, IDEAS_THINKING } from './config';
import type { IdeasPayload } from './ideas-payload';
import { checkIdeas, PROPOSE_TOOL, runIdeas } from './ideas-loop';
import { buildIdeasSystemPrompt, formatIdeasPayload } from './ideas-prompt';

function fakeClient(script: Record<string, unknown>[]) {
  const bodies: Anthropic.Beta.MessageCreateParamsNonStreaming[] = [];
  let next = 0;
  const client: ChatClient = {
    beta: {
      messages: {
        create: async (body) => {
          bodies.push(JSON.parse(JSON.stringify(body)));
          const response = script[Math.min(next, script.length - 1)];
          next++;
          return response as unknown as Anthropic.Beta.BetaMessage;
        },
      },
    },
  };
  return { client, bodies };
}

const payload: IdeasPayload = {
  rolls: 400,
  tableMinimum: 25,
  replayBankroll: 2000,
  hasFaces: false,
  seven: { pctOfRolls: 12.4, fairPctOfRolls: 16.7, z: -2.6 },
  patterns: [
    {
      label: '6 (easy or hard)',
      hitsPerStretch: 2.4,
      fairHitsPerStretch: 1.67,
      pctOfStretchesWithAny: 71.3,
      fairPctOfStretchesWithAny: 62.5,
      z: 2.1,
    },
  ],
  bets: [{ label: 'Place 6', fairHouseEdgePct: 1.52, firstHalfEdgePct: 9.8, z: 1.9, profit: 340, busted: false }],
  presses: [],
};

const strategy = (id: string, bets: unknown[]) =>
  JSON.stringify({ id, name: 'Test idea', description: 'Test idea.', bets });
const place68 = strategy('place-68', [
  { kind: 'place', point: 6, amount: 'minimum', when: 'pointOn' },
  { kind: 'place', point: 8, amount: 'minimum', when: 'pointOn' },
]);
const hopPair = strategy('hop-33', [{ kind: 'hopPair', faces: [3, 3], amount: 1 }]);
const idea = (strategy_json: string, rationale = 'Your rolls showed a 6 in 71.3% of stretches.') => ({
  strategy_json,
  rationale,
});
const proposal = (...ideas: unknown[]) => ({
  stop_reason: 'tool_use',
  content: [{ type: 'tool_use', id: 'u1', name: PROPOSE_TOOL, input: { ideas } }],
});

describe('checkIdeas', () => {
  const text = formatIdeasPayload(payload);

  test('accepts a valid idea', () => {
    const checked = checkIdeas({ ideas: [idea(place68)] }, payload, text);
    expect(checked.rejected).toEqual([]);
    expect(checked.ideas[0].strategy.id).toBe('place-68');
  });

  test('rejects bad JSON, bad strategies and face hops without faces', () => {
    const checked = checkIdeas(
      {
        ideas: [idea('{not json'), idea(strategy('x', [{ kind: 'place', point: 7, amount: 15 }])), idea(hopPair)],
      },
      payload,
      text,
    );
    expect(checked.ideas).toEqual([]);
    expect(checked.rejected.map((r) => r.index)).toEqual([0, 1, 2]);
    expect(checked.rejected[0].reason).toBe('strategy_json is not valid JSON');
    expect(checked.rejected[2].reason).toMatch(/need dice faces/);
  });

  test('rejects a rationale that invents a number', () => {
    const checked = checkIdeas({ ideas: [idea(place68, 'This wins 58% of the time.')] }, payload, text);
    expect(checked.rejected[0].reason).toMatch(/not in the stats: 58/);
  });

  test('rejects a rationale that cites a regression the bets do not make', () => {
    const checked = checkIdeas({ ideas: [idea(place68, 'Regress the 6 and 8 after a win.')] }, payload, text);
    expect(checked.rejected[0].reason).toBe('the rationale mentions a regression, but no bet sets regressTo');
  });

  test('keeps at most three ideas and rejects repeated ids', () => {
    const checked = checkIdeas({ ideas: [idea(place68), idea(place68), idea(place68), idea(place68)] }, payload, text);
    expect(checked.ideas).toHaveLength(1);
    expect(checked.rejected.map((r) => r.reason)).toEqual([
      'the id "place-68" is used twice',
      'the id "place-68" is used twice',
      'only 3 ideas are allowed',
    ]);
  });
});

describe('runIdeas', () => {
  test('returns valid ideas in one call, with the fixed model settings and first-half stats only', async () => {
    const { client, bodies } = fakeClient([proposal(idea(place68))]);
    const outcome = await runIdeas(client, payload);
    expect(outcome).toMatchObject({ status: 'ok', rejected: [], repaired: false });
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toMatchObject({ model: IDEAS_MODEL, thinking: IDEAS_THINKING, tool_choice: { type: 'auto' } });
    expect(bodies[0].messages).toEqual([{ role: 'user', content: formatIdeasPayload(payload) }]);
  });

  test('sends the errors back once and keeps the repaired list', async () => {
    const { client, bodies } = fakeClient([proposal(idea('{bad')), proposal(idea(place68))]);
    const outcome = await runIdeas(client, payload);
    expect(outcome).toMatchObject({ status: 'ok', rejected: [], repaired: true });
    const last = bodies[1].messages[bodies[1].messages.length - 1] as unknown as { content: Record<string, unknown>[] };
    expect(last.content[0]).toMatchObject({ type: 'tool_result', tool_use_id: 'u1', is_error: true });
    expect(String(last.content[0].content)).toContain('idea 1: strategy_json is not valid JSON');
  });

  test('caches the tool and system prompt, and the repair turn sends the same prefix to read it back', async () => {
    const { client, bodies } = fakeClient([proposal(idea('{bad')), proposal(idea(place68))]);
    await runIdeas(client, payload);
    const cached = [{ type: 'text', text: buildIdeasSystemPrompt(), cache_control: { type: 'ephemeral' } }];
    expect(bodies[0].system).toEqual(cached);
    expect(bodies[1].system).toEqual(bodies[0].system);
    expect(bodies[1].tools).toEqual(bodies[0].tools);
    // No automatic caching: the per-player payload would pay the write premium on every request.
    expect(bodies[0]).not.toHaveProperty('cache_control');
  });

  test('stops after one repair and reports what is still wrong', async () => {
    const { client, bodies } = fakeClient([proposal(idea('{bad')), proposal(idea(hopPair))]);
    const outcome = await runIdeas(client, payload);
    expect(bodies).toHaveLength(2);
    expect(outcome).toMatchObject({ status: 'ok', ideas: [], repaired: true });
    if (outcome.status === 'ok') expect(outcome.rejected[0].reason).toMatch(/need dice faces/);
  });

  test('keeps the first turn when the repair turn fails', async () => {
    const { client } = fakeClient([
      proposal(idea(place68), idea('{bad')),
      { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Sorry.' }] },
    ]);
    const outcome = await runIdeas(client, payload);
    expect(outcome).toMatchObject({ status: 'ok', repaired: false });
    if (outcome.status === 'ok') expect(outcome.ideas.map((i) => i.strategy.id)).toEqual(['place-68']);
  });

  test('maps a refusal, a cut-off reply and a text-only reply to fixed statuses', async () => {
    expect(await runIdeas(fakeClient([{ stop_reason: 'refusal', content: [] }]).client, payload)).toEqual({
      status: 'declined',
    });
    expect(await runIdeas(fakeClient([{ stop_reason: 'max_tokens', content: [] }]).client, payload)).toEqual({
      status: 'truncated',
    });
    expect(
      await runIdeas(
        fakeClient([{ stop_reason: 'end_turn', content: [{ type: 'text', text: 'hi' }] }]).client,
        payload,
      ),
    ).toEqual({ status: 'empty' });
  });
});
