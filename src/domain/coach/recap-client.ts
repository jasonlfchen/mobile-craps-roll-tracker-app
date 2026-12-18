/** Served by the API route in src/app/api/dice-coach+api.ts. */
export const RECAP_PATH = '/api/dice-coach';

export type RecapResult = { ok: true; narration: string } | { ok: false; message: string };

/** What the user sees for each error code the route returns. Nothing upstream is shown. */
const MESSAGES: Record<string, string> = {
  'rate-limited': 'Too many recap requests. Try again in a minute.',
  busy: 'The recap service is busy. Try again shortly.',
  declined: 'A recap could not be written for this session.',
  'invalid-payload': 'This session could not be sent for a recap.',
  'invalid-json': 'This session could not be sent for a recap.',
  'too-large': 'This session is too large for a recap.',
  'not-configured': 'Recaps are not available right now.',
  upstream: 'Recaps are not available right now.',
  'empty-response': 'The recap came back empty. Try again.',
};

const FALLBACK_MESSAGE = 'Recaps are not available right now.';

/** The user-facing message for a route error code. Unknown codes get the generic message. */
export function recapErrorMessage(code: unknown): string {
  return typeof code === 'string' && Object.prototype.hasOwnProperty.call(MESSAGES, code)
    ? MESSAGES[code]
    : FALLBACK_MESSAGE;
}

/**
 * Reads the route's response. A 200 with a non-empty narration is a success. Anything else maps
 * to a message, including responses that are not JSON.
 */
export function parseRecapResponse(status: number, body: unknown): RecapResult {
  if (status === 200 && typeof body === 'object' && body !== null && 'narration' in body) {
    const narration = (body as { narration: unknown }).narration;
    if (typeof narration === 'string' && narration.trim().length > 0) {
      return { ok: true, narration: narration.trim() };
    }
    return { ok: false, message: MESSAGES['empty-response'] };
  }
  const code =
    typeof body === 'object' && body !== null && 'error' in body ? (body as { error: unknown }).error : undefined;
  return { ok: false, message: recapErrorMessage(code) };
}
