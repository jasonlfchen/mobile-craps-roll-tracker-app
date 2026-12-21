import { placeAmount, type PointNumber } from '../../bets/edge';
import type { SimRoll } from '../../bets/simulate';
import { HARDWAY_POINTS, type PlaceBet, type Strategy, type StrategyBet } from '../../bets/strategy';
import { EDGE_MIN_ROLLS } from './config';
import { splitPoint } from './edge-table';
import { replayProfit, type ReplayResult } from './replay';

/**
 * Press variants: the main Place and hardway bets, flat and pressed, replayed on the player's rolls.
 * Pressing changes how much is bet, not the house edge, so profit on the $2,000 replay is the measure.
 * Rows are chosen on the first half and checked on the held-out half, as ideas are: with dozens of
 * variants, ranking by the held-out half would just pick the luckiest one on the rolls that judge it.
 */

/** How a variant presses. 'flat' is the base it is compared with. */
export type PressStyleId = 'flat' | 'full-1' | 'full-2' | 'half-2' | 'regress';

export const PRESS_STYLE_TEXT: Record<Exclude<PressStyleId, 'flat'>, string> = {
  'full-1': 'full press ×1',
  'full-2': 'full press ×2',
  'half-2': 'half press ×2',
  regress: 'regress, then full press ×1',
};

export type PressRow = {
  /** `${baseId}:${style}`, such as "place-6:half-2". */
  id: string;
  baseId: string;
  /** The base bet, such as "Place 6", "Hard 8" or "6 and 8". */
  baseLabel: string;
  style: Exclude<PressStyleId, 'flat'>;
  strategy: Strategy;
  firstHalf: ReplayResult;
  heldOut: ReplayResult;
  /** The same base bet unpressed, for comparison. */
  flatFirstHalf: ReplayResult;
  flatHeldOut: ReplayResult;
};

export type PressReport = { rolls: number; splitAt: number; rows: PressRow[] };

type Base = { id: string; label: string; kind: 'place' | 'hardway'; points: readonly number[] };

const GROUPS: readonly Base[] = [
  { id: 'six-eight', label: '6 and 8', kind: 'place', points: [6, 8] },
  { id: 'inside', label: 'Inside (5, 6, 8, 9)', kind: 'place', points: [5, 6, 8, 9] },
  { id: 'across', label: 'Across (4, 5, 6, 8, 9, 10)', kind: 'place', points: [4, 5, 6, 8, 9, 10] },
];

const BASES: readonly Base[] = [
  ...([4, 5, 6, 8, 9, 10] as const).map((point) => ({
    id: `place-${point}`,
    label: `Place ${point}`,
    kind: 'place' as const,
    points: [point],
  })),
  ...HARDWAY_POINTS.map((point) => ({
    id: `hard-${point}`,
    label: `Hard ${point}`,
    kind: 'hardway' as const,
    points: [point],
  })),
  ...GROUPS,
];

/** Every style a base can take. Regression starts at double, so it suits Place bets only. */
function stylesFor(base: Base): Exclude<PressStyleId, 'flat'>[] {
  return base.kind === 'place' ? ['full-1', 'full-2', 'half-2', 'regress'] : ['full-1', 'full-2', 'half-2'];
}

/** The bets of one variant at this table. Every bet works only while a point is on. */
export function variantBets(base: Base, style: PressStyleId, tableMinimum: number): StrategyBet[] {
  const presses = style === 'full-1' || style === 'regress' ? 1 : style === 'flat' ? undefined : 2;
  const pressing = {
    ...(presses === undefined ? {} : { presses }),
    ...(style === 'half-2' ? { pressStyle: 'half' as const } : {}),
  };
  if (base.kind === 'hardway') {
    const point = base.points[0] as (typeof HARDWAY_POINTS)[number];
    return [{ kind: 'hardway', point, amount: 'minimum', ...pressing, when: 'pointOn' }];
  }
  // A group presses as one: any win counts toward the shared press count. A regression works on each
  // number alone, so a regressed group keeps per-number counts.
  const group = base.points.length > 1 && style !== 'regress' && style !== 'flat';
  return base.points.map((p): PlaceBet => {
    const point = p as PointNumber;
    const amount = style === 'regress' ? placeAmount(point, tableMinimum) * 2 : 'minimum';
    return {
      kind: 'place',
      point,
      amount,
      ...pressing,
      ...(style === 'regress' ? { regressTo: 'minimum' as const } : {}),
      ...(group ? { pressScope: 'group' as const } : {}),
      when: 'pointOn',
    };
  });
}

function strategyOf(id: string, name: string, bets: StrategyBet[]): Strategy {
  return { id: id.replace(':', '-'), name, description: '', bets };
}

/**
 * The best style of each base bet, in order, up to `limit`. Rows are already sorted by first-half
 * profit, so one bet pressed three ways does not crowd out the others.
 */
export function bestPerBase(rows: readonly PressRow[], limit: number): PressRow[] {
  const seen = new Set<string>();
  const best: PressRow[] = [];
  for (const row of rows) {
    if (best.length >= limit) break;
    if (seen.has(row.baseId)) continue;
    seen.add(row.baseId);
    best.push(row);
  }
  return best;
}

/**
 * Every press variant of the main Place and hardway bets, replayed on $2,000 on each half, ordered by
 * first-half profit. Null below EDGE_MIN_ROLLS, as for the edge table.
 */
export function buildPressVariants(rolls: readonly SimRoll[], tableMinimum: number): PressReport | null {
  if (rolls.length < EDGE_MIN_ROLLS) return null;
  const splitAt = splitPoint(rolls.length);
  const first = rolls.slice(0, splitAt);
  const held = rolls.slice(splitAt);
  const rows: PressRow[] = [];
  for (const base of BASES) {
    const flat = strategyOf(base.id, base.label, variantBets(base, 'flat', tableMinimum));
    const flatFirstHalf = replayProfit(flat, first, tableMinimum);
    const flatHeldOut = replayProfit(flat, held, tableMinimum);
    for (const style of stylesFor(base)) {
      const id = `${base.id}:${style}`;
      const strategy = strategyOf(
        id,
        `${base.label}, ${PRESS_STYLE_TEXT[style]}`,
        variantBets(base, style, tableMinimum),
      );
      rows.push({
        id,
        baseId: base.id,
        baseLabel: base.label,
        style,
        strategy,
        firstHalf: replayProfit(strategy, first, tableMinimum),
        heldOut: replayProfit(strategy, held, tableMinimum),
        flatFirstHalf,
        flatHeldOut,
      });
    }
  }
  rows.sort((a, b) => b.firstHalf.profit - a.firstHalf.profit || a.id.localeCompare(b.id));
  return { rolls: rolls.length, splitAt, rows };
}
