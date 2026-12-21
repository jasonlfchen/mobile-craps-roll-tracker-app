import Anthropic from '@anthropic-ai/sdk';

import { MAX_IDEAS_PAYLOAD_CHARS, parseIdeasPayload } from '@/domain/coach/edge/ideas-payload';
import { runIdeas } from '@/domain/coach/edge/ideas-loop';
import { createFixedWindowLimiter } from '@/domain/coach/rate-limit';

/** Per client address, per minute. Each request can make two model calls. */
const limiter = createFixedWindowLimiter({ limit: 10, windowMs: 60_000 });

function json(body: unknown, status: number): Response {
  return Response.json(body, { status });
}

/**
 * POST /api/strategy-ideas
 * Body: an ideas payload from `buildIdeasPayload`: first-half stats only, no rolls.
 * Returns `{ ideas, rejected, repaired }` on success, or `{ error }` with a fixed code. Upstream
 * error text is never returned. The client tests each idea on the held-out half itself.
 */
export async function POST(request: Request): Promise<Response> {
  // The key is read here, on the server. It is never prefixed EXPO_PUBLIC_, so it is not bundled.
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.error('strategy-ideas: ANTHROPIC_API_KEY is not set');
    return json({ error: 'not-configured' }, 503);
  }

  const client = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  if (!limiter.allow(client)) return json({ error: 'rate-limited' }, 429);

  const raw = await request.text();
  if (raw.length > MAX_IDEAS_PAYLOAD_CHARS) return json({ error: 'too-large' }, 413);

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: 'invalid-json' }, 400);
  }

  const payload = parseIdeasPayload(body);
  if (!payload) return json({ error: 'invalid-payload' }, 400);

  try {
    const outcome = await runIdeas(new Anthropic({ apiKey }), payload);
    if (outcome.status === 'declined') return json({ error: 'declined' }, 422);
    if (outcome.status !== 'ok') return json({ error: 'empty-response' }, 502);
    return json({ ideas: outcome.ideas, rejected: outcome.rejected, repaired: outcome.repaired }, 200);
  } catch (error) {
    // Log the status and class only. Messages can echo request content.
    if (error instanceof Anthropic.APIError) {
      console.error(`strategy-ideas: upstream ${error.status ?? 'error'} ${error.constructor.name}`);
    } else {
      console.error('strategy-ideas: request failed');
    }
    if (error instanceof Anthropic.RateLimitError) return json({ error: 'busy' }, 503);
    return json({ error: 'upstream' }, 502);
  }
}
