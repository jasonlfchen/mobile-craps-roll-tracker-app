import { SEVEN, STANDARD_RULES, type TableRules } from './rules';

/** Where the table is before a roll: waiting for a come-out, or a point is on. */
export type TableState = { phase: 'come-out' } | { phase: 'point'; point: number };

/**
 * What a roll did to the table.
 * natural: won on the come-out. craps: lost on the come-out. point-set: came out as a point.
 * point-made: the point repeated. seven-out: a 7 before the point. neutral: nothing changed.
 */
export type RollOutcome = 'natural' | 'craps' | 'point-set' | 'point-made' | 'seven-out' | 'neutral';

export type RollStep = {
  outcome: RollOutcome;
  stateBefore: TableState;
  stateAfter: TableState;
};

export const COME_OUT: TableState = { phase: 'come-out' };

/** What one roll does to the table from a given state. Shared by the replay and the simulator. */
export function stepTable(state: TableState, total: number, rules: TableRules = STANDARD_RULES): RollStep {
  if (state.phase === 'come-out') {
    if (rules.naturals.includes(total)) return { outcome: 'natural', stateBefore: state, stateAfter: COME_OUT };
    if (rules.craps.includes(total)) return { outcome: 'craps', stateBefore: state, stateAfter: COME_OUT };
    if (rules.points.includes(total)) {
      return { outcome: 'point-set', stateBefore: state, stateAfter: { phase: 'point', point: total } };
    }
    // A total the rules do not cover leaves the table as it was.
    return { outcome: 'neutral', stateBefore: state, stateAfter: state };
  }
  if (total === state.point) return { outcome: 'point-made', stateBefore: state, stateAfter: COME_OUT };
  if (total === SEVEN) return { outcome: 'seven-out', stateBefore: state, stateAfter: COME_OUT };
  return { outcome: 'neutral', stateBefore: state, stateAfter: state };
}

/** Replays the whole sequence of totals, so editing an earlier roll changes every later outcome. */
export function replayTable(totals: readonly number[], rules: TableRules = STANDARD_RULES): RollStep[] {
  const steps: RollStep[] = [];
  let state = COME_OUT;
  for (const total of totals) {
    const next = stepTable(state, total, rules);
    steps.push(next);
    state = next.stateAfter;
  }
  return steps;
}

/** The state the next roll will be thrown into. */
export function nextTableState(totals: readonly number[], rules: TableRules = STANDARD_RULES): TableState {
  const steps = replayTable(totals, rules);
  return steps.length === 0 ? COME_OUT : steps[steps.length - 1].stateAfter;
}
