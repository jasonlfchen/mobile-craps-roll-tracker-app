import { monteCarlo, type SimRoll } from '../../bets/simulate';
import { parseStrategy, type Strategy } from '../../bets/strategy';
import { EVAL_ROLLS_PER_SESSION, EVAL_SEED, EVAL_SESSIONS } from '../chat/config';
import { MAX_IDEAS } from './config';
import { evaluateHalves, judge, type EdgeTable, type EdgeVerdict, type HalfResult } from './edge-table';

/** Served by the API route in src/app/api/strategy-ideas+api.ts. */
export const IDEAS_PATH = '/api/strategy-ideas';

export type ReceivedIdea = { strategy: Strategy; rationale: string };

export type IdeasResult = { ok: true; ideas: ReceivedIdea[]; rejectedCount: number } | { ok: false; message: string };

/** An idea after the device has played it on both halves of the log. */
export type EvaluatedIdea = ReceivedIdea & {
  /** The house edge on fair dice, from seeded sessions. */
  fairHouseEdge: number;
  firstHalf: HalfResult;
  heldOut: HalfResult;
  verdict: EdgeVerdict;
};

const MESSAGES: Record<string, string> = {
  'rate-limited': 'Too many requests. Try again in a minute.',
  busy: 'The ideas service is busy. Try again shortly.',
  declined: 'Ideas could not be written for this session.',
  'invalid-payload': 'This session could not be sent for ideas.',
  'invalid-json': 'This session could not be sent for ideas.',
  'too-large': 'This session is too large to send for ideas.',
  'not-configured': 'Strategy ideas are not available right now.',
  upstream: 'Strategy ideas are not available right now.',
  'empty-response': 'No ideas came back. Try again.',
};
const FALLBACK = 'Strategy ideas are not available right now.';

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Reads the route's response. Every strategy is parsed again here, so the device never plays a
 * strategy it would not accept from the chat or the betting screen.
 */
export function parseIdeasResponse(status: number, body: unknown, tableMinimum: number): IdeasResult {
  if (status !== 200 || !isObject(body) || !Array.isArray(body.ideas)) {
    const code = isObject(body) ? body.error : undefined;
    return {
      ok: false,
      message:
        typeof code === 'string' && Object.prototype.hasOwnProperty.call(MESSAGES, code) ? MESSAGES[code] : FALLBACK,
    };
  }
  const ideas: ReceivedIdea[] = [];
  let rejectedCount = Array.isArray(body.rejected) ? body.rejected.length : 0;
  for (const raw of body.ideas.slice(0, MAX_IDEAS)) {
    const parsed = isObject(raw) ? parseStrategy(raw.strategy, tableMinimum) : null;
    const rationale = isObject(raw) && typeof raw.rationale === 'string' ? raw.rationale.trim() : '';
    if (parsed?.ok && rationale.length > 0 && rationale.length <= 200) {
      ideas.push({ strategy: parsed.strategy, rationale });
    } else {
      rejectedCount++;
    }
  }
  if (ideas.length === 0 && rejectedCount === 0) return { ok: false, message: MESSAGES['empty-response'] };
  return { ok: true, ideas, rejectedCount };
}

/**
 * Plays each idea on the first half and the held-out half, under the same bar as the edge table
 * (which already counted MAX_IDEAS ideas in it), and on fair dice for its house edge.
 */
export function evaluateIdeas(
  ideas: readonly ReceivedIdea[],
  rolls: readonly SimRoll[],
  table: Extract<EdgeTable, { status: 'ok' }>,
  tableMinimum: number,
): EvaluatedIdea[] {
  return ideas.map((idea) => {
    const { firstHalf, heldOut } = evaluateHalves(idea.strategy, rolls, table.splitAt, tableMinimum);
    const fair = monteCarlo(idea.strategy, {
      seed: EVAL_SEED,
      sessions: EVAL_SESSIONS,
      rollsPerSession: EVAL_ROLLS_PER_SESSION,
      tableMinimum,
    });
    return {
      ...idea,
      fairHouseEdge: fair.houseEdge,
      firstHalf,
      heldOut,
      verdict: judge(firstHalf, heldOut, table.zRequired, rolls.length),
    };
  });
}
