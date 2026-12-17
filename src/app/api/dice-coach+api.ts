import Anthropic from '@anthropic-ai/sdk';

import { parseCoachPayload, MAX_PAYLOAD_CHARS } from '@/domain/coach/payload';
import { buildSystemPrompt, formatPayload } from '@/domain/coach/prompt';
import { createFixedWindowLimiter } from '@/domain/coach/rate-limit';

/** Model for the recap. Set by the owner; change it here, not per request. */
const MODEL = 'claude-sonnet-5-5';

/** The recap is at most four sentences, so this is a ceiling, not a target. */
const MAX_TOKENS = 400;

/** Per client address, per minute. In-memory, so per server instance. See rate-limit.ts. */
const limiter = createFixedWindowLimiter({ limit: 20, windowMs: 60_000 });

function json(body: unknown, status: number): Response {
  return Response.json(body, { status });
}

/**
 * POST /api/dice-coach
 * Body: a findings payload from `findNotableRolls`, rounded as the prompt module formats it.
 * Returns `{ narration }` on success, or `{ error }` with a fixed code. Upstream error text is never returned.
 */
export async function POST(request: Request): Promise<Response> {
  // The key is read here, on the server. It is never prefixed EXPO_PUBLIC_, so it is not bundled.
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.error('dice-coach: ANTHROPIC_API_KEY is not set');
    return json({ error: 'not-configured' }, 503);
  }

  const client = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  if (!limiter.allow(client)) return json({ error: 'rate-limited' }, 429);

  const raw = await request.text();
  if (raw.length > MAX_PAYLOAD_CHARS) return json({ error: 'too-large' }, 413);

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: 'invalid-json' }, 400);
  }

  const payload = parseCoachPayload(body);
  if (!payload) return json({ error: 'invalid-payload' }, 400);

  const anthropic = new Anthropic({ apiKey });
  try {
    const response = await anthropic.beta.messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      system: buildSystemPrompt(),
      messages: [{ role: 'user', content: formatPayload(payload) }],
      output_config: { effort: 'medium' },
      // Refusal fallbacks are on by default for this model family. The server re-runs a declined
      // request on the fallback model inside the same call.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });

    if (response.stop_reason === 'refusal') return json({ error: 'declined' }, 422);

    const narration = response.content
      .flatMap((block) => (block.type === 'text' ? [block.text] : []))
      .join('')
      .trim();
    if (narration.length === 0) return json({ error: 'empty-response' }, 502);

    return json({ narration }, 200);
  } catch (error) {
    // Log the status and class only. Messages can echo request content.
    if (error instanceof Anthropic.APIError) {
      console.error(`dice-coach: upstream ${error.status ?? 'error'} ${error.constructor.name}`);
    } else {
      console.error('dice-coach: request failed');
    }
    if (error instanceof Anthropic.RateLimitError) return json({ error: 'busy' }, 503);
    return json({ error: 'upstream' }, 502);
  }
}
