import Anthropic from '@anthropic-ai/sdk';

import { MAX_CHAT_BODY_CHARS } from '@/domain/coach/chat/config';
import { parseChatRequest } from '@/domain/coach/chat/request';
import { buildChatSystemPrompt } from '@/domain/coach/chat/prompt';
import { runChat } from '@/domain/coach/chat/loop';
import { createFixedWindowLimiter } from '@/domain/coach/rate-limit';

/** Per client address, per minute. Each request can run several model calls, so the limit is lower than the recap's. */
const limiter = createFixedWindowLimiter({ limit: 10, windowMs: 60_000 });

function json(body: unknown, status: number): Response {
  return Response.json(body, { status });
}

/**
 * POST /api/dice-coach-chat
 * Body: `{ messages: [{role, content}], rolls: [{total, hardWay}], tableMinimum }`. The player's
 * messages and session are sent each time; the server keeps no state.
 * Returns `{ reply, trace }` on success, or `{ error }` with a fixed code. Upstream text is never returned.
 */
export async function POST(request: Request): Promise<Response> {
  // The key is read here, on the server. It is never prefixed EXPO_PUBLIC_, so it is not bundled.
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.error('dice-coach-chat: ANTHROPIC_API_KEY is not set');
    return json({ error: 'not-configured' }, 503);
  }

  const client = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  if (!limiter.allow(client)) return json({ error: 'rate-limited' }, 429);

  const raw = await request.text();
  if (raw.length > MAX_CHAT_BODY_CHARS) return json({ error: 'too-large' }, 413);

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: 'invalid-json' }, 400);
  }

  const chat = parseChatRequest(body);
  if (!chat) return json({ error: 'invalid-request' }, 400);

  const anthropic = new Anthropic({ apiKey });
  try {
    const outcome = await runChat(
      anthropic,
      chat.messages,
      { rolls: chat.rolls, tableMinimum: chat.tableMinimum },
      buildChatSystemPrompt(chat.tableMinimum),
    );

    switch (outcome.status) {
      case 'ok':
        return json({ reply: outcome.reply, trace: outcome.trace }, 200);
      case 'declined':
        return json({ error: 'declined' }, 422);
      case 'truncated':
      case 'empty':
      case 'tool-limit':
      case 'step-limit':
        return json({ error: outcome.status }, 502);
    }
  } catch (error) {
    // Log the status and class only. Messages can echo request content.
    if (error instanceof Anthropic.APIError) {
      console.error(`dice-coach-chat: upstream ${error.status ?? 'error'} ${error.constructor.name}`);
    } else {
      console.error('dice-coach-chat: request failed');
    }
    if (error instanceof Anthropic.RateLimitError) return json({ error: 'busy' }, 503);
    return json({ error: 'upstream' }, 502);
  }
}
