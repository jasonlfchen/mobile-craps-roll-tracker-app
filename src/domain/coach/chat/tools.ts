import { CATALOG, findStrategy } from '../../bets/catalog';
import { monteCarlo, walkForward } from '../../bets/simulate';
import { parseStrategy, type Strategy } from '../../bets/strategy';
import { tableMinimumViolation } from '../../bets/minimums';
import { findNotableRolls, type RollInput } from '../findings';
import { toPayload } from '../prompt';
import {
  EVAL_BANKROLL,
  EVAL_ROLLS_PER_SESSION,
  EVAL_SEED,
  EVAL_SESSIONS,
  MAX_COMPARED,
  MAX_STRATEGY_JSON_CHARS,
} from './config';
import type { SessionRoll } from './request';

/** What a tool may read from the request. The table minimum is set by the app, not the model. */
export type ToolContext = { rolls: readonly SessionRoll[]; tableMinimum: number };

export type ToolResult = { ok: true; data: unknown } | { ok: false; error: string };

/** Anthropic tool definitions. Strict, with no extra fields, so the model's arguments follow the schema. */
/**
 * The strategy JSON format, shown to the model. Built from the same example the tests parse with
 * parseStrategy, so the documented format cannot drift from the validator.
 */
export const STRATEGY_EXAMPLE = {
  id: 'place-6-8',
  name: 'Place 6 and 8',
  description: 'Place the 6 and 8 at the table minimum.',
  bets: [
    { kind: 'place', point: 6, amount: 'minimum' },
    { kind: 'place', point: 8, amount: 'minimum' },
  ],
};

export const STRATEGY_FORMAT =
  'JSON object {id (lowercase letters, digits, dashes), name, description, bets (1 to 8 items)}. ' +
  'Each bet is one of: ' +
  '{kind:"line", line:"pass"|"dontPass", amount: whole number or "minimum", odds:"none"|"max"|1-5, progression:"flat"|"martingale", maxDoublings (1-8 if martingale, else 0)}; ' +
  '{kind:"place", point:4|5|6|8|9|10, amount: whole number or "minimum", presses: optional 1-4 (each win presses the bet, then the next win collects and drops it back to the base), pressStyle: optional "full" (default, doubles the bet) or "half" (adds half, in the number\'s units; needs presses), pressScope: optional "self" (default, each number has its own count) or "group" (all group bets share one count), regressTo: optional whole number or "minimum" below a numeric amount (the first win drops the bet to it and collects the rest; presses count from there; a 7 starts over at amount; not with group), when: optional}; ' +
  '{kind:"field", amount: whole number or "minimum", when: optional}; ' +
  '{kind:"anySeven", amount, when: optional}; ' +
  '{kind:"hardway", point:4|6|8|10, amount: whole number or "minimum", presses: optional 1-4, pressStyle: optional "full" or "half" (a win presses the bet back up, $5 units; the easy way or a 7 resets it), when: optional}; ' +
  '{kind:"hop", total: a total the dice can make, way:"easy"|"hard", amount (bet on each pair of that total: easy 6 is 1-5 and 2-4), when: optional}; ' +
  '{kind:"hopPair", faces:[1-6, 1-6], amount, when: optional} (one exact pair; needs the dice faces). ' +
  'when is "always" (default), "pointOn" (works only while a point is on) or "comeOut" (works only on come-out rolls). ' +
  `Example: ${JSON.stringify(STRATEGY_EXAMPLE)}`;

export const TOOL_DEFINITIONS = [
  {
    name: 'list_strategies',
    description: 'List the named betting strategies in the catalog, with their ids and descriptions.',
    strict: true,
    input_schema: { type: 'object', properties: {}, required: [], additionalProperties: false },
  },
  {
    name: 'evaluate_strategy',
    description:
      'Simulate one betting strategy at the player table minimum over many seeded sessions. Returns the simulated house edge, risk of ruin and spread. Pass either a catalog id or a strategy as a JSON string.',
    strict: true,
    input_schema: {
      type: 'object',
      properties: {
        strategy_id: { type: ['string', 'null'], description: 'A catalog id, or null when strategy_json is used.' },
        strategy_json: {
          type: ['string', 'null'],
          description: `A strategy as JSON text, or null when strategy_id is used. Format: ${STRATEGY_FORMAT}`,
        },
      },
      required: ['strategy_id', 'strategy_json'],
      additionalProperties: false,
    },
  },
  {
    name: 'compare_strategies',
    description:
      'Evaluate several catalog strategies on the same seeded sessions and rank them by simulated house edge.',
    strict: true,
    input_schema: {
      type: 'object',
      properties: {
        strategy_ids: { type: 'array', items: { type: 'string' }, description: 'Catalog ids, 2 to 4 of them.' },
      },
      required: ['strategy_ids'],
      additionalProperties: false,
    },
  },
  {
    name: 'backtest_on_session',
    description:
      'Test a strategy on the player session. The first half builds the result and the second half is the out-of-sample test. Returns both halves and a verdict. Short sessions give no verdict.',
    strict: true,
    input_schema: {
      type: 'object',
      properties: {
        strategy_id: { type: ['string', 'null'], description: 'A catalog id, or null when strategy_json is used.' },
        strategy_json: { type: ['string', 'null'], description: 'A strategy as JSON text, or null.' },
      },
      required: ['strategy_id', 'strategy_json'],
      additionalProperties: false,
    },
  },
  {
    name: 'session_findings',
    description:
      "Report the notable patterns in the player's session: numbers, bet groups and hard ways that differ from chance, with the sample sizes. Short sessions give none.",
    strict: true,
    input_schema: { type: 'object', properties: {}, required: [], additionalProperties: false },
  },
] as const;

const NO_INPUT = (input: unknown): input is Record<string, never> =>
  typeof input === 'object' && input !== null && Object.keys(input).length === 0;

const round2 = (value: number) => Math.round(value * 100) / 100;

type Obj = Record<string, unknown>;
const isObject = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Resolves a strategy from a catalog id or from JSON text. Each is validated against the table minimum. */
function resolveStrategy(input: Obj, ctx: ToolContext): { strategy: Strategy } | { error: string } {
  const hasId = typeof input.strategy_id === 'string';
  const hasJson = typeof input.strategy_json === 'string';
  if (hasId === hasJson) return { error: 'give exactly one of strategy_id or strategy_json' };

  if (hasId) {
    const strategy = findStrategy(input.strategy_id as string);
    if (!strategy) return { error: `unknown strategy id ${input.strategy_id}` };
    return checkMinimum(strategy, ctx);
  }

  const text = input.strategy_json as string;
  if (text.length > MAX_STRATEGY_JSON_CHARS) return { error: 'strategy_json is too long' };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { error: 'strategy_json is not valid JSON' };
  }
  const result = parseStrategy(parsed, ctx.tableMinimum);
  return result.ok ? { strategy: result.strategy } : { error: result.error };
}

/** Catalog strategies are written at $15, so they can break at another table minimum. Check them too. */
function checkMinimum(strategy: Strategy, ctx: ToolContext): { strategy: Strategy } | { error: string } {
  const violation = tableMinimumViolation(strategy.bets, ctx.tableMinimum);
  return violation ? { error: `${strategy.id} does not fit this table: ${violation}` } : { strategy };
}

function evaluation(strategy: Strategy, ctx: ToolContext) {
  const result = monteCarlo(strategy, {
    seed: EVAL_SEED,
    sessions: EVAL_SESSIONS,
    rollsPerSession: EVAL_ROLLS_PER_SESSION,
    bankroll: EVAL_BANKROLL,
    tableMinimum: ctx.tableMinimum,
  });
  return {
    strategyId: strategy.id,
    name: strategy.name,
    tableMinimum: ctx.tableMinimum,
    sessions: result.sessions,
    rollsPerSession: result.rollsPerSession,
    bankroll: EVAL_BANKROLL,
    meanNetPerSession: round2(result.meanNet),
    spreadPerSession: round2(result.sdNet),
    simulatedHouseEdgePercent: round2(result.houseEdge * 100),
    riskOfRuinPercent: round2(result.riskOfRuin * 100),
  };
}

/** Runs one tool. Errors are returned as data the model can read and correct, never thrown. */
export function runTool(name: string, input: unknown, ctx: ToolContext): ToolResult {
  switch (name) {
    case 'list_strategies': {
      if (!NO_INPUT(input)) return { ok: false, error: 'list_strategies takes no input' };
      return {
        ok: true,
        data: CATALOG.map((s) => ({ id: s.id, name: s.name, description: s.description })),
      };
    }

    case 'evaluate_strategy': {
      if (!isObject(input)) return { ok: false, error: 'invalid input' };
      const resolved = resolveStrategy(input, ctx);
      if ('error' in resolved) return { ok: false, error: resolved.error };
      return { ok: true, data: evaluation(resolved.strategy, ctx) };
    }

    case 'compare_strategies': {
      if (!isObject(input) || !Array.isArray(input.strategy_ids)) return { ok: false, error: 'invalid input' };
      const ids = input.strategy_ids;
      if (ids.length < 2 || ids.length > MAX_COMPARED || !ids.every((id) => typeof id === 'string')) {
        return { ok: false, error: `give 2 to ${MAX_COMPARED} catalog ids` };
      }
      const rows = [];
      for (const id of ids as string[]) {
        const strategy = findStrategy(id);
        if (!strategy) return { ok: false, error: `unknown strategy id ${id}` };
        const checked = checkMinimum(strategy, ctx);
        if ('error' in checked) return { ok: false, error: checked.error };
        rows.push(evaluation(strategy, ctx));
      }
      // Lowest simulated house edge first: the least costly strategy to play.
      rows.sort((a, b) => a.simulatedHouseEdgePercent - b.simulatedHouseEdgePercent);
      return { ok: true, data: { ranking: rows } };
    }

    case 'backtest_on_session': {
      if (!isObject(input)) return { ok: false, error: 'invalid input' };
      const resolved = resolveStrategy(input, ctx);
      if ('error' in resolved) return { ok: false, error: resolved.error };
      // Each roll says whether it was a double (its hard way), which hardways and hops by total need.
      const rolls = ctx.rolls.map((r) => ({ total: r.total, double: r.hardWay !== null }));
      let result: ReturnType<typeof walkForward>;
      try {
        result = walkForward(resolved.strategy, rolls, { tableMinimum: ctx.tableMinimum });
      } catch (error) {
        // A hop on an exact pair needs faces, which chat sessions do not carry.
        return { ok: false, error: error instanceof Error ? error.message : 'the strategy could not be tested' };
      }
      return {
        ok: true,
        data: {
          strategyId: resolved.strategy.id,
          sessionRolls: rolls.length,
          inSample: { rolls: result.inSample.rolls, netDollars: result.inSample.net, z: result.inSample.z },
          outOfSample: { rolls: result.outOfSample.rolls, netDollars: result.outOfSample.net, z: result.outOfSample.z },
          verdict: result.verdict,
          overfitWarning: result.overfitWarning,
        },
      };
    }

    case 'session_findings': {
      if (!NO_INPUT(input)) return { ok: false, error: 'session_findings takes no input' };
      const inputs: RollInput[] = ctx.rolls.map((r) => ({ total: r.total, hardWay: r.hardWay }));
      return { ok: true, data: toPayload(findNotableRolls(inputs)) };
    }

    default:
      return { ok: false, error: `unknown tool ${name}` };
  }
}
