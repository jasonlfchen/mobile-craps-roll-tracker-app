import type { Face } from '../dice';
import { PLACE_UNIT, type PointNumber } from './edge';
import { hopCombos, type HopWay } from './hops';
import { DEFAULT_PAYOUTS } from './payouts';
import { tableMinimumViolation } from './minimums';

/** Odds behind a Pass or Don't Pass line bet: none, the table maximum for the point, or a multiple of the line bet (at most 5x). */
export type OddsSetting = 'none' | 'max' | number;

/**
 * When a bet is working, judged by the table state before the roll. 'always' (the default) works on
 * every roll. 'pointOn' works only while a point is on. 'comeOut' works only on come-out rolls. A bet
 * that is not working on a roll neither wins nor loses, and a standing bet stays on the table.
 */
export type Timing = 'always' | 'pointOn' | 'comeOut';
export const TIMINGS: readonly Timing[] = ['always', 'pointOn', 'comeOut'];

export type LineBet = {
  kind: 'line';
  line: 'pass' | 'dontPass';
  /** 'minimum' sizes the line bet to the table minimum, like the field. */
  amount: number | 'minimum';
  odds: OddsSetting;
  /** flat keeps the amount; martingale doubles after each loss, up to maxDoublings. */
  progression: 'flat' | 'martingale';
  maxDoublings: number;
};

/**
 * A Place bet stays on until a 7 takes it down. 'minimum' sizes it to the table minimum, rounded up
 * so it pays exactly (a $15 table takes $18 on the 6). An explicit amount must be a multiple of the
 * point's unit, so a strategy cannot place a bet that does not pay exactly.
 */
export type PlaceBet = {
  kind: 'place';
  point: PointNumber;
  amount: number | 'minimum';
  /**
   * Power press: after each win the bet doubles, for this many presses. The next win after that
   * collects, and the bet drops back to its base amount and starts the cycle again. Omitted means
   * no pressing. A 7 takes the bet down and everything starts over.
   */
  presses?: number;
  /**
   * 'self' (default): each number keeps its own press count. 'group': every group bet shares one count,
   * so any two wins on the group are presses and the third collects and regresses all of them.
   */
  pressScope?: 'self' | 'group';
  when?: Timing;
};

/**
 * The field is re-bet every working roll. Any amount at or above the table minimum; 'minimum' means
 * exactly the table minimum.
 */
export type FieldBet = { kind: 'field'; amount: number | 'minimum'; when?: Timing };

/** Any 7 is re-bet every working roll. */
export type AnySevenBet = { kind: 'anySeven'; amount: number; when?: Timing };

/** Hardway points: the doubles that can be made the hard way and lost the easy way. */
export type HardwayPoint = 4 | 6 | 8 | 10;
export const HARDWAY_POINTS: readonly HardwayPoint[] = [4, 6, 8, 10];

/**
 * A hardway stays up while it works. It wins when the point comes as a double, and loses on the easy
 * way or a 7; after a loss it is bet again, so each resolved decision counts its stake once. 'minimum'
 * sizes it to the table minimum.
 */
export type HardwayBet = { kind: 'hardway'; point: HardwayPoint; amount: number | 'minimum'; when?: Timing };

/**
 * A one-roll hop on a total. 'easy' bets `amount` on each non-double pair of the total (easy 6 is
 * 1-5 and 2-4, so $2 on the table for amount 1); 'hard' bets it on the double.
 */
export type HopBet = { kind: 'hop'; total: number; way: HopWay; amount: number; when?: Timing };

/** A one-roll hop on one exact pair of faces, in either order. Needs the dice faces of every roll. */
export type HopPairBet = { kind: 'hopPair'; faces: [Face, Face]; amount: number; when?: Timing };

export type StrategyBet = LineBet | PlaceBet | FieldBet | AnySevenBet | HardwayBet | HopBet | HopPairBet;

/** A betting strategy as plain JSON, so a model can propose one and the simulator can check it. */
export type Strategy = {
  id: string;
  name: string;
  description: string;
  bets: StrategyBet[];
};

export type ParseResult = { ok: true; strategy: Strategy } | { ok: false; error: string };

export const MAX_BETS = 8;
export const MAX_AMOUNT = 10_000;
export const MAX_ODDS_MULTIPLE = 5;
export const MAX_DOUBLINGS = 8;
export const MAX_PRESSES = 4;
const POINTS: readonly PointNumber[] = [4, 5, 6, 8, 9, 10];
const ID_PATTERN = /^[a-z0-9-]{1,40}$/;

type Obj = Record<string, unknown>;

function isObject(value: unknown): value is Obj {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Fails on any key outside the allowed set, so an invented field is an error, not a silent no-op. */
function onlyKeys(obj: Obj, allowed: string[]): string | null {
  const extra = Object.keys(obj).filter((key) => !allowed.includes(key));
  return extra.length > 0 ? `unknown field ${extra.join(', ')} (allowed: ${allowed.join(', ')})` : null;
}

function checkAmount(value: unknown, label: string): string | null {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > MAX_AMOUNT) {
    return `${label} must be a whole number from 1 to ${MAX_AMOUNT}`;
  }
  return null;
}

/** Reads an optional timing. Omitted stays omitted, so a parsed catalog strategy equals its source. */
function parseWhen(raw: Obj, where: string): { when: Partial<{ when: Timing }> } | { error: string } {
  if (raw.when === undefined) return { when: {} };
  if (!TIMINGS.includes(raw.when as Timing)) return { error: `${where}: when must be always, pointOn or comeOut` };
  return { when: { when: raw.when as Timing } };
}

function parseBet(raw: unknown, index: number): { bet: StrategyBet } | { error: string } {
  const where = `bet ${index + 1}`;
  if (!isObject(raw)) return { error: `${where} must be an object` };
  switch (raw.kind) {
    case 'line': {
      const extra = onlyKeys(raw, ['kind', 'line', 'amount', 'odds', 'progression', 'maxDoublings']);
      if (extra) return { error: `${where}: ${extra}` };
      if (raw.line !== 'pass' && raw.line !== 'dontPass') return { error: `${where}: line must be pass or dontPass` };
      if (raw.amount !== 'minimum') {
        const amountError = checkAmount(raw.amount, `${where} amount`);
        if (amountError) return { error: amountError };
      }
      const odds = raw.odds ?? 'none';
      const oddsOk =
        odds === 'none' ||
        odds === 'max' ||
        (typeof odds === 'number' && Number.isInteger(odds) && odds >= 1 && odds <= MAX_ODDS_MULTIPLE);
      if (!oddsOk)
        return { error: `${where}: odds must be none, max, or a whole multiple from 1 to ${MAX_ODDS_MULTIPLE}` };
      if (raw.progression !== 'flat' && raw.progression !== 'martingale') {
        return { error: `${where}: progression must be flat or martingale` };
      }
      const doublings = raw.maxDoublings ?? 0;
      if (raw.progression === 'martingale') {
        if (
          typeof doublings !== 'number' ||
          !Number.isInteger(doublings) ||
          doublings < 1 ||
          doublings > MAX_DOUBLINGS
        ) {
          return { error: `${where}: maxDoublings must be a whole number from 1 to ${MAX_DOUBLINGS}` };
        }
      }
      return {
        bet: {
          kind: 'line',
          line: raw.line,
          amount: raw.amount as number | 'minimum',
          odds: odds as OddsSetting,
          progression: raw.progression,
          maxDoublings: typeof doublings === 'number' ? doublings : 0,
        },
      };
    }
    case 'place': {
      const extra = onlyKeys(raw, ['kind', 'point', 'amount', 'presses', 'pressScope', 'when']);
      if (extra) return { error: `${where}: ${extra}` };
      if (!POINTS.includes(raw.point as PointNumber)) return { error: `${where}: point must be 4, 5, 6, 8, 9 or 10` };
      const timing = parseWhen(raw, where);
      if ('error' in timing) return timing;
      const point = raw.point as PointNumber;
      const presses = raw.presses;
      if (presses !== undefined) {
        if (typeof presses !== 'number' || !Number.isInteger(presses) || presses < 1 || presses > MAX_PRESSES) {
          return { error: `${where}: presses must be a whole number from 1 to ${MAX_PRESSES}` };
        }
      }
      const scope = raw.pressScope;
      if (scope !== undefined && scope !== 'self' && scope !== 'group') {
        return { error: `${where}: pressScope must be self or group` };
      }
      if (scope !== undefined && presses === undefined) {
        return { error: `${where}: pressScope needs presses` };
      }
      const pressed = {
        ...(presses === undefined ? {} : { presses: presses as number }),
        ...(scope === undefined ? {} : { pressScope: scope as 'self' | 'group' }),
        ...timing.when,
      };
      if (raw.amount === 'minimum') return { bet: { kind: 'place', point, amount: 'minimum', ...pressed } };
      const amountError = checkAmount(raw.amount, `${where} amount`);
      if (amountError) return { error: amountError };
      const unit = PLACE_UNIT[point];
      if ((raw.amount as number) % unit !== 0) {
        return {
          error: `${where}: Place ${point} must be a multiple of $${unit} to pay exactly (use 'minimum' for the table minimum)`,
        };
      }
      return { bet: { kind: 'place', point, amount: raw.amount as number, ...pressed } };
    }
    case 'field':
    case 'anySeven': {
      const extra = onlyKeys(raw, ['kind', 'amount', 'when']);
      if (extra) return { error: `${where}: ${extra}` };
      const timing = parseWhen(raw, where);
      if ('error' in timing) return timing;
      if (raw.kind === 'field') {
        if (raw.amount === 'minimum') return { bet: { kind: 'field', amount: 'minimum', ...timing.when } };
        const amountError = checkAmount(raw.amount, `${where} amount`);
        if (amountError) return { error: amountError };
        return { bet: { kind: 'field', amount: raw.amount as number, ...timing.when } };
      }
      const amountError = checkAmount(raw.amount, `${where} amount`);
      if (amountError) return { error: amountError };
      return { bet: { kind: raw.kind, amount: raw.amount as number, ...timing.when } };
    }
    case 'hardway': {
      const extra = onlyKeys(raw, ['kind', 'point', 'amount', 'when']);
      if (extra) return { error: `${where}: ${extra}` };
      if (!HARDWAY_POINTS.includes(raw.point as HardwayPoint))
        return { error: `${where}: point must be 4, 6, 8 or 10` };
      const timing = parseWhen(raw, where);
      if ('error' in timing) return timing;
      const point = raw.point as HardwayPoint;
      if (raw.amount === 'minimum') return { bet: { kind: 'hardway', point, amount: 'minimum', ...timing.when } };
      const amountError = checkAmount(raw.amount, `${where} amount`);
      if (amountError) return { error: amountError };
      return { bet: { kind: 'hardway', point, amount: raw.amount as number, ...timing.when } };
    }
    case 'hop': {
      const extra = onlyKeys(raw, ['kind', 'total', 'way', 'amount', 'when']);
      if (extra) return { error: `${where}: ${extra}` };
      if (raw.way !== 'easy' && raw.way !== 'hard') return { error: `${where}: way must be easy or hard` };
      if (typeof raw.total !== 'number' || hopCombos(raw.total, raw.way).length === 0) {
        return { error: `${where}: no ${raw.way} hop exists for total ${JSON.stringify(raw.total)}` };
      }
      const timing = parseWhen(raw, where);
      if ('error' in timing) return timing;
      const amountError = checkAmount(raw.amount, `${where} amount`);
      if (amountError) return { error: amountError };
      return {
        bet: { kind: 'hop', total: raw.total, way: raw.way, amount: raw.amount as number, ...timing.when },
      };
    }
    case 'hopPair': {
      const extra = onlyKeys(raw, ['kind', 'faces', 'amount', 'when']);
      if (extra) return { error: `${where}: ${extra}` };
      const faces = raw.faces;
      const isFace = (value: unknown) =>
        typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 6;
      if (!Array.isArray(faces) || faces.length !== 2 || !faces.every(isFace)) {
        return { error: `${where}: faces must be two whole numbers from 1 to 6` };
      }
      const timing = parseWhen(raw, where);
      if ('error' in timing) return timing;
      const amountError = checkAmount(raw.amount, `${where} amount`);
      if (amountError) return { error: amountError };
      // Stored lowest face first, so 4-2 and 2-4 are the same bet.
      const [a, b] = faces as [Face, Face];
      const pair: [Face, Face] = a <= b ? [a, b] : [b, a];
      return { bet: { kind: 'hopPair', faces: pair, amount: raw.amount as number, ...timing.when } };
    }
    default:
      return {
        error: `${where}: kind must be line, place, field, anySeven, hardway, hop or hopPair (got ${JSON.stringify(raw.kind)})`,
      };
  }
}

/** What makes two bets the same bet, for the one-of-each rule. */
function betKey(bet: StrategyBet): string {
  switch (bet.kind) {
    case 'place':
      return `place${bet.point}`;
    case 'hardway':
      return `hardway${bet.point}`;
    case 'hop':
      return `${bet.way} hop ${bet.total}`;
    case 'hopPair':
      return `hop ${bet.faces[0]}-${bet.faces[1]}`;
    default:
      return bet.kind;
  }
}

/**
 * Checks untrusted JSON (for example, a strategy a model wrote) and returns a typed Strategy or
 * the first problem. Limits: at most one line bet, one place bet per point, one field, one any-seven
 * bet, one hardway per point, one hop per total and way, one hop per pair, and at most MAX_BETS
 * bets in all.
 */
export function parseStrategy(input: unknown, tableMinimum: number = DEFAULT_PAYOUTS.tableMinimum): ParseResult {
  if (!isObject(input)) return { ok: false, error: 'strategy must be an object' };
  const extra = onlyKeys(input, ['id', 'name', 'description', 'bets']);
  if (extra) return { ok: false, error: extra };
  if (typeof input.id !== 'string' || !ID_PATTERN.test(input.id)) {
    return { ok: false, error: 'id must be lowercase letters, digits or dashes, up to 40 characters' };
  }
  if (typeof input.name !== 'string' || input.name.length < 1 || input.name.length > 80) {
    return { ok: false, error: 'name must be 1 to 80 characters' };
  }
  if (typeof input.description !== 'string' || input.description.length > 400) {
    return { ok: false, error: 'description must be at most 400 characters' };
  }
  if (!Array.isArray(input.bets) || input.bets.length < 1 || input.bets.length > MAX_BETS) {
    return { ok: false, error: `bets must be a list of 1 to ${MAX_BETS}` };
  }
  const bets: StrategyBet[] = [];
  for (const [index, raw] of input.bets.entries()) {
    const parsed = parseBet(raw, index);
    if ('error' in parsed) return { ok: false, error: parsed.error };
    bets.push(parsed.bet);
  }
  const violation = tableMinimumViolation(bets, tableMinimum);
  if (violation) return { ok: false, error: violation };
  const counts = new Map<string, number>();
  for (const bet of bets) {
    const key = betKey(bet);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  for (const [key, count] of counts) {
    if (count > 1) return { ok: false, error: `only one ${key} bet is allowed` };
  }
  // Group bets share one press count, so they must all agree on it.
  const groupPresses = new Set(
    bets.flatMap((bet) => (bet.kind === 'place' && bet.pressScope === 'group' ? [bet.presses] : [])),
  );
  if (groupPresses.size > 1) {
    return { ok: false, error: 'every group press bet must have the same presses count' };
  }
  return {
    ok: true,
    strategy: { id: input.id, name: input.name, description: input.description, bets },
  };
}
