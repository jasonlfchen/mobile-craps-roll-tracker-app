import type Anthropic from '@anthropic-ai/sdk';

import { CHAT_EFFORT, CHAT_MAX_TOKENS, CHAT_MODEL, CHAT_THINKING, MAX_MODEL_STEPS, MAX_TOOL_CALLS } from './config';
import type { ChatMessage } from './request';
import { cachedSystem } from '../cache';
import { runTool, TOOL_DEFINITIONS, type ToolContext } from './tools';

/** The one SDK call the loop makes. Tests pass a fake with this shape. */
export type ChatClient = {
  beta: {
    messages: {
      create(body: Anthropic.Beta.MessageCreateParamsNonStreaming): Promise<Anthropic.Beta.BetaMessage>;
    };
  };
};

/** Which tools ran and whether each succeeded. No tool inputs or results, so nothing sensitive is logged. */
export type TraceEntry = { name: string; ok: boolean };

export type ChatOutcome =
  | { status: 'ok'; reply: string; trace: TraceEntry[] }
  | { status: 'declined' | 'truncated' | 'empty' | 'tool-limit' | 'step-limit'; trace: TraceEntry[] };

/**
 * Runs one player turn. The model may call tools; each call is answered from the server-side
 * tools and the results go back in the same conversation. Stops at the step and tool caps.
 * History is the text turns the client sent. Tool blocks live only within one turn.
 */
export async function runChat(
  client: ChatClient,
  history: readonly ChatMessage[],
  ctx: ToolContext,
  system: string,
): Promise<ChatOutcome> {
  const convo: Anthropic.Beta.BetaMessageParam[] = history.map((m) => ({ role: m.role, content: m.content }));
  const trace: TraceEntry[] = [];
  let toolCalls = 0;

  for (let step = 0; step < MAX_MODEL_STEPS; step++) {
    const response = await client.beta.messages.create({
      model: CHAT_MODEL,
      max_tokens: CHAT_MAX_TOKENS,
      thinking: CHAT_THINKING,
      output_config: { effort: CHAT_EFFORT },
      // An explicit breakpoint caches the tools and system prompt; automatic caching (top level) moves a
      // second breakpoint to the end of the conversation, so each later step and turn reads the history.
      system: cachedSystem(system),
      cache_control: { type: 'ephemeral' },
      tools: TOOL_DEFINITIONS as unknown as Anthropic.Beta.BetaToolUnion[],
      tool_choice: { type: 'auto' },
      messages: convo,
    });

    if (response.stop_reason === 'refusal') return { status: 'declined', trace };
    if (response.stop_reason === 'max_tokens') return { status: 'truncated', trace };

    const uses = response.content.filter((block) => block.type === 'tool_use');
    if (response.stop_reason !== 'tool_use' || uses.length === 0) {
      const reply = response.content
        .flatMap((block) => (block.type === 'text' ? [block.text] : []))
        .join('')
        .trim();
      return reply.length > 0 ? { status: 'ok', reply, trace } : { status: 'empty', trace };
    }

    if (toolCalls + uses.length > MAX_TOOL_CALLS) return { status: 'tool-limit', trace };
    toolCalls += uses.length;

    convo.push({ role: 'assistant', content: response.content });
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = uses.map((use) => {
      const outcome = runTool(use.name, use.input, ctx);
      trace.push({ name: use.name, ok: outcome.ok });
      return outcome.ok
        ? { type: 'tool_result', tool_use_id: use.id, content: JSON.stringify(outcome.data) }
        : {
            type: 'tool_result',
            tool_use_id: use.id,
            content: JSON.stringify({ error: outcome.error }),
            is_error: true,
          };
    });
    convo.push({ role: 'user', content: results });
  }

  return { status: 'step-limit', trace };
}
