import type Anthropic from '@anthropic-ai/sdk';

/**
 * A fixed system prompt as one text block with a prompt-cache breakpoint. The API renders tools, then
 * system, then messages, so this one breakpoint caches the tool definitions and the system prompt
 * together. The prefix is the same for every player, so a request within 5 minutes of another
 * (the default ephemeral TTL) reads it at a tenth of the input price; a write costs 1.25 times.
 */
export function cachedSystem(text: string): Anthropic.Beta.BetaTextBlockParam[] {
  return [{ type: 'text', text, cache_control: { type: 'ephemeral' } }];
}
