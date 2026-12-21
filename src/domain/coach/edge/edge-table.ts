import type { Face } from '../../dice';
import { FACE_COMBOS } from '../../face-combos';
import { houseEdge, placeAmount, type BetId, type PointNumber } from '../../bets/edge';
import { hopCombos } from '../../bets/hops';
import { HARDWAY_IDS } from '../../bets/minimums';
import { DEFAULT_PAYOUTS, type PayoutConfig } from '../../bets/payouts';
import { walkForward, type SimRoll } from '../../bets/simulate';
import { HARDWAY_POINTS, type Strategy, type StrategyBet } from '../../bets/strategy';
import { EDGE_MIN_ROLLS, FAMILY_ALPHA, MAX_IDEAS } from './config';
import { bonferroniZ } from './significance';

/** One half of the log, from the player's side: net and wagered dollars, and the z of net per roll. */
export type HalfResult = {
  rolls: number;
  net: number;
  wagered: number;
  /** net / wagered. Positive means the player came out ahead on this bet. Null with nothing wagered. */
  playerEdge: number | null;
  z: number | null;
};

/**
 * held-up: ahead on the first half, and ahead on the held-out half by at least the corrected bar.
 * no-edge: anything else, which is what fair dice give. insufficient-rolls: too few rolls to judge.
 */
export type EdgeVerdict = 'held-up' | 'no-edge' | 'insufficient-rolls';

export type EdgeCandidate = { id: string; label: string; strategy: Strategy; fairHouseEdge: number };

export type EdgeRow = EdgeCandidate & { firstHalf: HalfResult; heldOut: HalfResult; verdict: EdgeVerdict };

export type EdgeTable =
  | {
      status: 'ok';
      rolls: number;
      /** First-half length; the held-out half is the rest. */
      splitAt: number;
      /** Things counted in the Bonferroni bar: every bet in the table plus MAX_IDEAS. */
      tests: number;
      /** The held-out z a result must reach to be called held up. */
      zRequired: number;
      /** Sorted by first-half player edge, best first. */
      rows: EdgeRow[];
    }
  | { status: 'insufficient-rolls'; rolls: number; minRolls: number };

type UniverseOptions = { tableMinimum: number; hasFaces: boolean; payouts?: PayoutConfig };

const POINTS: readonly PointNumber[] = [4, 5, 6, 8, 9, 10];
const TIMED: readonly { when: 'always' | 'pointOn'; id: string; label: string }[] = [
  { when: 'always', id: 'every-roll', label: 'every roll' },
  { when: 'pointOn', id: 'point-on', label: 'point on' },
];

const strategyOf = (id: string, label: string, bet: StrategyBet): Strategy => ({
  id,
  name: label,
  description: label,
  bets: [bet],
});

/**
 * The fair house edge of a single bet, from the closed forms in edge.ts. A Place 4 or 10 at or above
 * the auto-buy threshold is a Buy. The starting amount decides: a pressed Place 4 or 10 that grows past
 * the threshold is paid as a Buy by the simulator but is not re-priced here, so below the threshold the
 * edge of a pressed 4 or 10 reads slightly high.
 */
export function fairEdgeOfBet(bet: StrategyBet, tableMinimum: number, payouts: PayoutConfig = DEFAULT_PAYOUTS): number {
  switch (bet.kind) {
    case 'place': {
      const amount = bet.amount === 'minimum' ? placeAmount(bet.point, tableMinimum) : bet.amount;
      const buys = payouts.autoBuyPoints.includes(bet.point) && amount >= payouts.autoBuyMinimum;
      return houseEdge(`${buys ? 'buy' : 'place'}${bet.point}` as BetId, payouts);
    }
    case 'hardway':
      return houseEdge(HARDWAY_IDS[bet.point], payouts);
    case 'hop':
      return houseEdge(bet.way === 'hard' ? 'hopHard' : 'hopEasy', payouts);
    case 'hopPair':
      return houseEdge(bet.faces[0] === bet.faces[1] ? 'hopHard' : 'hopEasy', payouts);
    case 'field':
      return houseEdge('field', payouts);
    case 'anySeven':
      return houseEdge('anySeven', payouts);
    case 'line':
      return houseEdge(bet.line, payouts);
  }
}

/**
 * Every single bet the table tests. Place bets and hardways work while a point is on, as casinos run
 * them; one-roll bets are tested both every roll and only while a point is on. Hops on an exact pair
 * need faces and are left out without them.
 */
export function edgeUniverse({ tableMinimum, hasFaces, payouts = DEFAULT_PAYOUTS }: UniverseOptions): EdgeCandidate[] {
  const candidates: EdgeCandidate[] = [];
  const add = (id: string, label: string, bet: StrategyBet) =>
    candidates.push({
      id,
      label,
      strategy: strategyOf(id, label, bet),
      fairHouseEdge: fairEdgeOfBet(bet, tableMinimum, payouts),
    });

  for (const point of POINTS)
    add(`place-${point}`, `Place ${point}`, { kind: 'place', point, amount: 'minimum', when: 'pointOn' });
  for (const point of HARDWAY_POINTS) {
    add(`hard-${point}`, `Hard ${point}`, { kind: 'hardway', point, amount: 'minimum', when: 'pointOn' });
  }
  add('pass', 'Pass line', {
    kind: 'line',
    line: 'pass',
    amount: 'minimum',
    odds: 'none',
    progression: 'flat',
    maxDoublings: 0,
  });
  add('dont-pass', "Don't pass", {
    kind: 'line',
    line: 'dontPass',
    amount: 'minimum',
    odds: 'none',
    progression: 'flat',
    maxDoublings: 0,
  });

  const totals = [...new Set(FACE_COMBOS.map((combo) => combo.low + combo.high))].sort((a, b) => a - b);
  for (const timing of TIMED) {
    const suffix = ` (${timing.label})`;
    add(`field-${timing.id}`, `Field${suffix}`, { kind: 'field', amount: 'minimum', when: timing.when });
    add(`any-seven-${timing.id}`, `Any 7${suffix}`, { kind: 'anySeven', amount: 1, when: timing.when });
    for (const way of ['easy', 'hard'] as const) {
      for (const total of totals.filter((t) => hopCombos(t, way).length > 0)) {
        add(`hop-${way}-${total}-${timing.id}`, `Hop ${way} ${total}${suffix}`, {
          kind: 'hop',
          total,
          way,
          amount: 1,
          when: timing.when,
        });
      }
    }
    if (hasFaces) {
      for (const combo of FACE_COMBOS) {
        const faces: [Face, Face] = [combo.low, combo.high];
        add(`hop-${combo.key}-${timing.id}`, `Hop ${combo.key}${suffix}`, {
          kind: 'hopPair',
          faces,
          amount: 1,
          when: timing.when,
        });
      }
    }
  }
  return candidates;
}

function half(segment: { rolls: number; net: number; wagered: number; z: number | null }): HalfResult {
  return {
    rolls: segment.rolls,
    net: segment.net,
    wagered: segment.wagered,
    playerEdge: segment.wagered > 0 ? segment.net / segment.wagered : null,
    z: segment.z,
  };
}

/** Plays one strategy on both halves. Shared by the table and by the model's ideas. */
export function evaluateHalves(
  strategy: Strategy,
  rolls: readonly SimRoll[],
  splitAt: number,
  tableMinimum: number,
): { firstHalf: HalfResult; heldOut: HalfResult } {
  const result = walkForward(strategy, rolls, { splitAt, tableMinimum });
  return { firstHalf: half(result.inSample), heldOut: half(result.outOfSample) };
}

/** The verdict rule, shared by the table and the ideas, so both are held to the same bar. */
export function judge(firstHalf: HalfResult, heldOut: HalfResult, zRequired: number, totalRolls: number): EdgeVerdict {
  if (totalRolls < EDGE_MIN_ROLLS) return 'insufficient-rolls';
  return firstHalf.net > 0 && heldOut.z !== null && heldOut.z >= zRequired ? 'held-up' : 'no-edge';
}

/** Half the log, rounded down: the first half is what the model may see. */
export const splitPoint = (rolls: number) => Math.floor(rolls / 2);

/** The Bonferroni bar for a table of `size` bets, with room for MAX_IDEAS ideas. */
export const requiredZ = (size: number) => bonferroniZ(size + MAX_IDEAS, FAMILY_ALPHA);

/**
 * Tests every single bet on the player's rolls: an estimate from the first half, checked on the
 * held-out second half. Pure; nothing here is shown to a model.
 */
export function buildEdgeTable(
  rolls: readonly SimRoll[],
  { tableMinimum, payouts = DEFAULT_PAYOUTS }: { tableMinimum: number; payouts?: PayoutConfig },
): EdgeTable {
  if (rolls.length < EDGE_MIN_ROLLS)
    return { status: 'insufficient-rolls', rolls: rolls.length, minRolls: EDGE_MIN_ROLLS };
  const hasFaces = rolls.every((roll) => roll.faces !== undefined);
  const universe = edgeUniverse({ tableMinimum, hasFaces, payouts });
  const splitAt = splitPoint(rolls.length);
  const zRequired = requiredZ(universe.length);
  const rows = universe.map((candidate): EdgeRow => {
    const { firstHalf, heldOut } = evaluateHalves(candidate.strategy, rolls, splitAt, tableMinimum);
    return { ...candidate, firstHalf, heldOut, verdict: judge(firstHalf, heldOut, zRequired, rolls.length) };
  });
  rows.sort((a, b) => (b.firstHalf.playerEdge ?? -Infinity) - (a.firstHalf.playerEdge ?? -Infinity));
  return { status: 'ok', rolls: rolls.length, splitAt, tests: universe.length + MAX_IDEAS, zRequired, rows };
}
