import { useMemo } from 'react';

import { type RollAnalysis, analyzeRoll } from '@/domain/roll';
import { type RollStats, computeRollStats, runningSrr } from '@/domain/stats';
import { type NumberStat, computeNumberStats } from '@/domain/number-stats';
import { type GroupStat, computeGroupStats } from '@/domain/group-stats';
import { type HardWayStat, computeHardWayStats } from '@/domain/hard-way-stats';
import type { DiceSet } from '@/domain/dice-set';
import type { StoredRoll } from '@/db/rolls-repo';

export type SessionAnalysis = {
  /** One analysis per roll, in roll order. Parallel to the `rolls` input. */
  rolls: (StoredRoll & RollAnalysis)[];
  stats: RollStats;
  /** Running SRR after each roll, for the Running SRR chart. */
  srrSeries: (number | null)[];
  /** Tossed vs probable counts for totals 2–12, with 2 SD bounds. */
  numberStats: NumberStat[];
  /** Across, Inside, Outside, Field, Horn and World: tossed vs probable share of rolls. */
  groupStats: GroupStat[];
  /** H4, H6, H8, H10, Aces and Boxcars: how often each double came up. */
  hardWayStats: HardWayStat[];
};

/** Derives every per-roll and session-level value from raw rolls. Nothing here is stored. */
export function useSessionAnalysis(diceSet: DiceSet | null, rolls: StoredRoll[] | undefined): SessionAnalysis {
  return useMemo(() => {
    const source = rolls ?? [];
    const analyzed = diceSet
      ? source.map((roll) => ({ ...roll, ...analyzeRoll(diceSet, roll) }))
      : [];
    const totals = analyzed.map((roll) => roll.total);
    return {
      rolls: analyzed,
      stats: computeRollStats(totals),
      srrSeries: runningSrr(totals),
      numberStats: computeNumberStats(totals),
      groupStats: computeGroupStats(totals),
      hardWayStats: computeHardWayStats(analyzed.map((roll) => roll.hardWay)),
    };
  }, [diceSet, rolls]);
}
