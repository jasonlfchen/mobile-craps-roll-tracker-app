import { hopCombos } from '../../bets/hops';
import { SEVEN, STANDARD_RULES, type TableRules } from '../../bets/rules';
import { replayTable } from '../../bets/table-state';
import { FACE_COMBOS } from '../../face-combos';
import { BET_GROUPS } from '../../group-stats';
import { waysToRoll } from '../../number-stats';

/** What the pattern stats read from a roll: its total, and whether the dice were a double. */
export type PatternRoll = { total: number; double: boolean };

/** Something counted between 7s: a total, the easy or hard way of a total, or a group of totals. */
export type PatternSubject = {
  id: string;
  label: string;
  /** Chance a fair roll is this subject. */
  probability: number;
  matches: (roll: PatternRoll) => boolean;
};

/**
 * A subject's counts, compared with fair dice. A stretch is the run of rolls between two 7s (the log
 * start counts as a boundary; the unfinished run after the last 7 is left out). Each z is null when
 * the sample is too small for the normal approximation.
 */
export type PatternStat = {
  id: string;
  label: string;
  /** Mean times the subject was rolled per stretch, and what fair dice give: p / P(7). */
  meanPerStretch: number;
  fairMeanPerStretch: number;
  meanZ: number | null;
  /** Share of stretches with the subject at least once, and what fair dice give: p / (p + P(7)). */
  shareWithAny: number;
  fairShareWithAny: number;
  shareZ: number | null;
  /** Its rate per roll while a point is on, and the fair rate. */
  pointOnRolls: number;
  pointOnRate: number | null;
  fairRate: number;
  pointOnZ: number | null;
};

export type PatternReport = {
  rolls: number;
  stretches: number;
  /** Sevens per roll, against 1/6 for fair dice. */
  seven: { observed: number | null; fair: number; z: number | null };
  subjects: PatternStat[];
};

/** A count needs about this many expected cases on each side before its z is reported. */
const MIN_EXPECTED = 5;

const SEVEN_PROBABILITY = waysToRoll(SEVEN) / 36;

/** Easy and hard ways exist for the totals that can be made as a double and as a mixed pair. */
function totalsWithBothWays(): number[] {
  const totals = [...new Set(FACE_COMBOS.map((combo) => combo.low + combo.high))];
  return totals.filter((t) => hopCombos(t, 'easy').length > 0 && hopCombos(t, 'hard').length > 0);
}

/** Pairs of numbers people bet together: each point with its partner on the other side of 7. */
const PAIRED = [
  [6, 8],
  [5, 9],
  [4, 10],
] as const;

/** Every subject counted. Built from the dice, so a new rule set changes the list without code. */
export function patternSubjects(): PatternSubject[] {
  const totals = [...new Set(FACE_COMBOS.map((combo) => combo.low + combo.high))]
    .filter((t) => t !== SEVEN)
    .sort((a, b) => a - b);
  const subjects: PatternSubject[] = totals.map((t) => ({
    id: `total-${t}`,
    label: `${t}`,
    probability: waysToRoll(t) / 36,
    matches: (roll) => roll.total === t,
  }));
  for (const t of totalsWithBothWays()) {
    subjects.push({
      id: `easy-${t}`,
      label: `easy ${t}`,
      probability: (hopCombos(t, 'easy').length * 2) / 36,
      matches: (roll) => roll.total === t && !roll.double,
    });
    subjects.push({
      id: `hard-${t}`,
      label: `hard ${t}`,
      probability: 1 / 36,
      matches: (roll) => roll.total === t && roll.double,
    });
  }
  for (const [a, b] of PAIRED) {
    subjects.push({
      id: `pair-${a}-${b}`,
      label: `${a} or ${b}`,
      probability: (waysToRoll(a) + waysToRoll(b)) / 36,
      matches: (roll) => roll.total === a || roll.total === b,
    });
  }
  for (const group of BET_GROUPS.filter((g) => !g.totals.includes(SEVEN))) {
    subjects.push({
      id: `group-${group.id}`,
      label: group.name.toLowerCase(),
      probability: group.totals.reduce((sum, t) => sum + waysToRoll(t), 0) / 36,
      matches: (roll) => group.totals.includes(roll.total),
    });
  }
  return subjects;
}

const zOrNull = (observed: number, expected: number, sd: number, ok: boolean) =>
  ok && sd > 0 ? (observed - expected) / sd : null;

/**
 * Counts every subject between 7s and while a point is on, against fair dice. Pure; the rules decide
 * when a point is on, and the 7 always ends a stretch.
 */
export function betweenSevens(rolls: readonly PatternRoll[], rules: TableRules = STANDARD_RULES): PatternReport {
  const subjects = patternSubjects();
  const steps = replayTable(
    rolls.map((r) => r.total),
    rules,
  );

  // Complete stretches only: each ends at a 7.
  const stretches: PatternRoll[][] = [];
  let current: PatternRoll[] = [];
  for (const roll of rolls) {
    if (roll.total === SEVEN) {
      stretches.push(current);
      current = [];
    } else {
      current.push(roll);
    }
  }
  const n = stretches.length;
  const pointOn = rolls.filter((_, i) => steps[i].stateBefore.phase === 'point');
  const sevens = rolls.filter((r) => r.total === SEVEN).length;

  const seven = {
    observed: rolls.length > 0 ? sevens / rolls.length : null,
    fair: SEVEN_PROBABILITY,
    z: zOrNull(
      sevens,
      rolls.length * SEVEN_PROBABILITY,
      Math.sqrt(rolls.length * SEVEN_PROBABILITY * (1 - SEVEN_PROBABILITY)),
      rolls.length * SEVEN_PROBABILITY >= MIN_EXPECTED,
    ),
  };

  const stats = subjects.map((subject): PatternStat => {
    const p = subject.probability;
    const counts = stretches.map((stretch) => stretch.filter(subject.matches).length);
    const total = counts.reduce((sum, c) => sum + c, 0);
    const withAny = counts.filter((c) => c > 0).length;

    // Hits before a 7 follow a geometric count: mean p/s, variance p(p+s)/s².
    const fairMean = p / SEVEN_PROBABILITY;
    const meanVariance = (p * (p + SEVEN_PROBABILITY)) / SEVEN_PROBABILITY ** 2;
    const fairShare = p / (p + SEVEN_PROBABILITY);
    const shareOk = n * fairShare >= MIN_EXPECTED && n * (1 - fairShare) >= MIN_EXPECTED;

    const hitsOn = pointOn.filter(subject.matches).length;
    const rateOk = pointOn.length * p >= MIN_EXPECTED && pointOn.length * (1 - p) >= MIN_EXPECTED;

    return {
      id: subject.id,
      label: subject.label,
      meanPerStretch: n > 0 ? total / n : 0,
      fairMeanPerStretch: fairMean,
      meanZ: zOrNull(total / Math.max(n, 1), fairMean, Math.sqrt(meanVariance / Math.max(n, 1)), shareOk),
      shareWithAny: n > 0 ? withAny / n : 0,
      fairShareWithAny: fairShare,
      shareZ: zOrNull(
        withAny / Math.max(n, 1),
        fairShare,
        Math.sqrt((fairShare * (1 - fairShare)) / Math.max(n, 1)),
        shareOk,
      ),
      pointOnRolls: pointOn.length,
      pointOnRate: pointOn.length > 0 ? hitsOn / pointOn.length : null,
      fairRate: p,
      pointOnZ: zOrNull(hitsOn, pointOn.length * p, Math.sqrt(pointOn.length * p * (1 - p)), rateOk),
    };
  });

  return { rolls: rolls.length, stretches: n, seven, subjects: stats };
}
