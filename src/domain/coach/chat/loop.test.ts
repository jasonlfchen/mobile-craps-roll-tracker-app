import type Anthropic from '@anthropic-ai/sdk';

import { MAX_MODEL_STEPS, MAX_TOOL_CALLS } from './config';
import { runChat, type ChatClient } from './loop';
import type { ChatMessage } from './request';

type Scripted = Record<string, unknown>;

/** A fake client that returns scripted responses in order and records each request body. */
function fakeClient(script: Scripted[]) {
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

const text = (value: string) => ({ type: 'text', text: value });
const reply = (value: string) => ({ stop_reason: 'end_turn', content: [text(value)] });
const toolUse = (id: string, name: string, input: unknown = {}) => ({ type: 'tool_use', id, name, input });
const toolStep = (...uses: unknown[]) => ({ stop_reason: 'tool_use', content: uses });

const history: ChatMessage[] = [{ role: 'user', content: 'Which is cheaper, the field or pass?' }];
const ctx = { rolls: [{ total: 7, hardWay: null }], tableMinimum: 15 };
const SYSTEM = 'test system prompt';

describe('runChat', () => {
  test('returns the reply when the model needs no tools', async () => {
    const { client } = fakeClient([reply('The field is the simpler bet.')]);
    const outcome = await runChat(client, history, ctx, SYSTEM);
    expect(outcome).toEqual({ status: 'ok', reply: 'The field is the simpler bet.', trace: [] });
  });

  test('runs a tool, sends its result back, and returns the final reply', async () => {
    const { client, bodies } = fakeClient([
      toolStep(toolUse('t1', 'list_strategies')),
      reply('The catalog has six strategies.'),
    ]);
    const outcome = await runChat(client, history, ctx, SYSTEM);

    expect(outcome).toEqual({
      status: 'ok',
      reply: 'The catalog has six strategies.',
      trace: [{ name: 'list_strategies', ok: true }],
    });
    // The second request carries the tool result, tied to the tool_use id.
    const second = bodies[1].messages;
    const resultTurn = second[second.length - 1] as { role: string; content: { type: string; tool_use_id: string }[] };
    expect(resultTurn.role).toBe('user');
    expect(resultTurn.content[0]).toMatchObject({ type: 'tool_result', tool_use_id: 't1' });
  });

  test('marks a failed tool call as an error result so the model can correct it', async () => {
    const { client, bodies } = fakeClient([
      toolStep(toolUse('t1', 'evaluate_strategy', { strategy_id: 'nope', strategy_json: null })),
      reply('That id is not in the catalog.'),
    ]);
    const outcome = await runChat(client, history, ctx, SYSTEM);

    expect(outcome).toMatchObject({ status: 'ok', trace: [{ name: 'evaluate_strategy', ok: false }] });
    const second = bodies[1].messages;
    const resultTurn = second[second.length - 1] as { content: { is_error?: boolean }[] };
    expect(resultTurn.content[0].is_error).toBe(true);
  });

  test('sends the model, the tools, the cached system prompt and thinking off on every call', async () => {
    const { client, bodies } = fakeClient([reply('ok')]);
    await runChat(client, history, ctx, SYSTEM);
    expect(bodies[0]).toMatchObject({
      model: 'claude-haiku-5-5',
      // One breakpoint on the fixed tools and system prompt, and automatic caching for the conversation.
      system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
      cache_control: { type: 'ephemeral' },
      tool_choice: { type: 'auto' },
      thinking: { type: 'disabled' },
    });
    expect((bodies[0].tools as { name: string }[]).map((t) => t.name)).toContain('evaluate_strategy');
  });

  test('stops when a refusal comes back', async () => {
    const { client } = fakeClient([{ stop_reason: 'refusal', content: [] }]);
    expect((await runChat(client, history, ctx, SYSTEM)).status).toBe('declined');
  });

  test('stops when the reply is cut off', async () => {
    const { client } = fakeClient([{ stop_reason: 'max_tokens', content: [text('partial')] }]);
    expect((await runChat(client, history, ctx, SYSTEM)).status).toBe('truncated');
  });

  test('reports an empty reply rather than returning nothing', async () => {
    const { client } = fakeClient([{ stop_reason: 'end_turn', content: [] }]);
    expect((await runChat(client, history, ctx, SYSTEM)).status).toBe('empty');
  });

  test('stops at the tool-call cap, before running the tools that would go over it', async () => {
    const threePerStep = toolStep(
      toolUse('a', 'list_strategies'),
      toolUse('b', 'list_strategies'),
      toolUse('c', 'list_strategies'),
    );
    const { client } = fakeClient([threePerStep]);
    const outcome = await runChat(client, history, ctx, SYSTEM);
    // Steps 1 and 2 run six calls; step 3 would make nine, over the cap of eight.
    expect(outcome.status).toBe('tool-limit');
    expect(outcome.trace).toHaveLength(6);
    expect(MAX_TOOL_CALLS).toBe(8);
  });

  test('stops at the model-step cap when the model keeps asking for tools', async () => {
    const { client, bodies } = fakeClient([toolStep(toolUse('x', 'list_strategies'))]);
    const outcome = await runChat(client, history, ctx, SYSTEM);
    expect(outcome.status).toBe('step-limit');
    expect(bodies).toHaveLength(MAX_MODEL_STEPS);
  });
});
