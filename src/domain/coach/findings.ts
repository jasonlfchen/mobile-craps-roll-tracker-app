import { computeGroupStats } from '../group-stats';
import { type DiceInfluence, diceInfluence } from '../dice-influence';
import type { FaceComboRoll } from '../face-combos';
import { computeHardWayStats } from '../hard-way-stats';
import { computeNumberStats, waysToRoll } from '../number-stats';
import type { RollAnalysis } from '../roll';
import { compareToProbable, computeRollStats, PROBABLE_BSR, PROBABLE_SRR, type ProbableStatus } from '../stats';

/** Fewest rolls before the coach says anything about a session. */
export const MIN_ROLLS = 36;

/** A subject is only eligible once its expected count reaches this, so the normal approximation holds. */
export const MIN_EXPECTED_COUNT = 5;

/** Stricter than the 2 SD bounds on the Stats screen, to limit false alarms across ~30 comparisons. */
export const Z_THRESHOLD = 2.5;

/** Most subject findings shown at once. The session finding is separate and does not count toward this. */
export const MAX_SUBJECT_FINDINGS = 3;

/**
 * Subjects that are never reported when they run cold. A cold seven is not useful to the player
 * this app is for; the exception would be Don't Pass players, who are out of scope.
 */
export const COLD_SUPPRESSED_KEYS: ReadonlySet<string> = new Set(['number:7']);

/**
 * The per-roll fields the engine reads. `analyzeRoll` output satisfies this. The faces are optional:
 * without them the dice-influence test is skipped, and the rest of the report is unchanged.
 */
export type RollInput = Pick<RollAnalysis, 'total' | 'hardWay'> & Partial<FaceComboRoll>;

/** `above` means the observed value is higher than expected, `below` lower. */
export type Direction = 'above' | 'below';

/** A number, bet group or hard way compared with its binomial expectation. */
export type SubjectFinding = {
  kind: 'number' | 'group' | 'hard-way';
  /** Stable identifier, for example `number:7` or `group:across`. */
  key: string;
  /** Name as the Stats screen shows it. */
  label: string;
  /** Dice totals this finding covers. */
  totals: readonly number[];
  direction: Direction;
  /** Rolls that landed in the subject. */
  observed: number;
  /** Rolls expected in the subject. */
  expected: number;
  /** Standard score against the binomial expectation. */
  z: number;
};

/** One of SRR or BSR compared with its probable value. `observed` is null when there has been no seven. */
export type RatioComparison = {
  observed: number | null;
  expected: number;
  direction: Direction;
};

/**
 * SRR and BSR together, as one finding. Each side is null when it is on par with its probable
 * value, so a session finding always has at least one side set.
 */
export type SessionFinding = {
  kind: 'session';
  key: 'session:ratios';
  srr: RatioComparison | null;
  bsr: RatioComparison | null;
  sevenCount: number;
};

export type Finding = SubjectFinding | SessionFinding;

/**
 * One ratio against its probable value. Always reported, even when on par, so the recap can
 * quote it. `observed` is null when there has been no seven.
 */
export type RatioStatus = {
  observed: number | null;
  expected: number;
  status: ProbableStatus;
};

/** SRR and BSR for the whole session, whether or not they stand out. */
export type SessionRatios = {
  sevenCount: number;
  srr: RatioStatus;
  bsr: RatioStatus;
};

export type CoachReport =
  | { status: 'insufficient-rolls'; rollCount: number; minRolls: number }
  | {
      status: 'ok';
      rollCount: number;
      ratios: SessionRatios;
      findings: Finding[];
      /** Whether the face pairs are spread evenly. Only present when every roll has its faces. */
      dice?: DiceInfluence;
    };

function hasFaces(roll: RollInput): roll is RollInput & FaceComboRoll {
  return roll.leftDie != null && roll.rightDie != null;
}

/**
 * Picks what the coach should talk about. Code makes every decision here; the model only
 * narrates the returned findings. An empty `findings` list means nothing stood out.
 */
export function findNotableRolls(rolls: readonly RollInput[]): CoachReport {
  const rollCount = rolls.length;
  if (rollCount < MIN_ROLLS) {
    return { status: 'insufficient-rolls', rollCount, minRolls: MIN_ROLLS };
  }

  const totals = rolls.map((r) => r.total);
  const hardWays = rolls.map((r) => r.hardWay);

  const candidates: Candidate[] = [
    ...computeNumberStats(totals).map((row) =>
      candidate({
        kind: 'number',
        key: `number:${row.total}`,
        label: String(row.total),
        totals: [row.total],
        observed: row.tossed,
        p: row.ways / 36,
        n: rollCount,
      }),
    ),
    ...computeGroupStats(totals).map((g) =>
      candidate({
        kind: 'group',
        key: `group:${g.id}`,
        label: g.name,
        totals: g.totals,
        observed: g.tossed,
        p: g.expectedPercent,
        n: rollCount,
      }),
    ),
    ...computeHardWayStats(hardWays).map((h) =>
      candidate({
        kind: 'hard-way',
        key: `hard-way:${h.id}`,
        label: h.name,
        totals: [h.total],
        observed: h.tossed,
        p: h.expectedPercent,
        n: rollCount,
      }),
    ),
  ].filter((c): c is Candidate => c !== null);

  const sevenCount = totals.filter((t) => t === 7).length;
  const subjects = rankAndCap(
    pruneRedundant(
      dropSuppressedCold(retestWithoutSevens(conditionOnHotNumbers(candidates, rollCount), rollCount, sevenCount)),
    ),
  );
  const session = sessionFinding(totals);

  const dice = rolls.every(hasFaces) ? diceInfluence(rolls) : undefined;
  return {
    status: 'ok',
    rollCount,
    ratios: sessionRatios(totals),
    findings: session ? [...subjects, session] : subjects,
    ...(dice ? { dice } : {}),
  };
}

/** A subject that has passed the eligibility gate, with the probability it was tested against. */
type Candidate = { finding: SubjectFinding; p: number; n: number };

type SubjectInput = {
  kind: SubjectFinding['kind'];
  key: string;
  label: string;
  totals: readonly number[];
  observed: number;
  /** Probability of one roll landing in the subject. */
  p: number;
  /** Number of rolls the subject is tested against. */
  n: number;
};

/** Null if the subject is not eligible (too few expected rolls) or does not clear the z threshold. */
function candidate(s: SubjectInput): Candidate | null {
  const expected = s.n * s.p;
  if (expected < MIN_EXPECTED_COUNT) return null;

  const z = (s.observed - expected) / Math.sqrt(s.n * s.p * (1 - s.p));
  if (Math.abs(z) < Z_THRESHOLD) return null;

  return {
    finding: {
      kind: s.kind,
      key: s.key,
      label: s.label,
      totals: s.totals,
      direction: z > 0 ? 'above' : 'below',
      observed: s.observed,
      expected,
      z,
    },
    p: s.p,
    n: s.n,
  };
}

/**
 * A cold subject is retested on the rolls the hot numbers did not take. With a fixed number of
 * rolls, a total running hot leaves fewer rolls for everything else, so a cold reading can be a
 * side effect rather than a real signal. If it still clears the threshold, it stays. Subjects
 * that include a hot total are left alone.
 */
function conditionOnHotNumbers(candidates: Candidate[], rollCount: number): Candidate[] {
  const hot = candidates.filter((c) => c.finding.kind === 'number' && c.finding.direction === 'above');
  if (hot.length === 0) return candidates;

  const hotRolls = hot.reduce((sum, c) => sum + c.finding.observed, 0);
  const hotP = hot.reduce((sum, c) => sum + c.p, 0);
  const hotTotals = new Set(hot.map((c) => c.finding.totals[0]));
  const n = rollCount - hotRolls;

  return candidates.flatMap((c) => {
    if (c.finding.direction !== 'below') return [c];
    if (c.finding.totals.some((t) => hotTotals.has(t))) return [c];

    const conditional = candidate({
      kind: c.finding.kind,
      key: c.finding.key,
      label: c.finding.label,
      totals: c.finding.totals,
      observed: c.finding.observed,
      p: c.p / (1 - hotP),
      n,
    });
    return conditional ? [conditional] : [];
  });
}

/**
 * A cold group that includes the seven is retested on the rolls that are not sevens. If the
 * seven is the cause, the group drops out. If its other totals are cold on their own, it stays.
 * Only groups are retested here. A cold seven is removed by COLD_SUPPRESSED_KEYS.
 */
function retestWithoutSevens(candidates: Candidate[], rollCount: number, sevenCount: number): Candidate[] {
  // With no sevens at all, the seven's share is still removed from the expectation.
  const n = rollCount - sevenCount;

  return candidates.flatMap((c) => {
    const { finding } = c;
    if (finding.direction !== 'below' || finding.kind !== 'group' || !finding.totals.includes(7)) return [c];

    const conditional = candidate({
      kind: finding.kind,
      key: finding.key,
      label: finding.label,
      totals: finding.totals,
      observed: finding.observed - sevenCount,
      p: (c.p - waysToRoll(7) / 36) / (1 - waysToRoll(7) / 36),
      n,
    });
    return conditional ? [conditional] : [];
  });
}

/** Removes cold subjects listed in COLD_SUPPRESSED_KEYS. Hot findings for the same subjects are kept. */
function dropSuppressedCold(candidates: Candidate[]): Candidate[] {
  return candidates.filter((c) => !(c.finding.direction === 'below' && COLD_SUPPRESSED_KEYS.has(c.finding.key)));
}

/**
 * Removes groups and hard ways that repeat a more specific number in the same direction. Across is
 * dropped when 6 is above, and World is dropped when 7 is above.
 */
function pruneRedundant(candidates: Candidate[]): SubjectFinding[] {
  const numbers = candidates.map((c) => c.finding).filter((f) => f.kind === 'number');
  return candidates
    .map((c) => c.finding)
    .filter((f) => {
      if (f.kind === 'number') return true;
      return !numbers.some((n) => n.direction === f.direction && f.totals.includes(n.totals[0]));
    });
}

/** Strongest first, by |z|, then key so the order is stable. */
function rankAndCap(findings: SubjectFinding[]): SubjectFinding[] {
  return [...findings]
    .sort((a, b) => Math.abs(b.z) - Math.abs(a.z) || a.key.localeCompare(b.key))
    .slice(0, MAX_SUBJECT_FINDINGS);
}

/**
 * SRR and BSR as one finding, or null when both are on par. With no seven yet, both are undefined
 * and each reports as above once the session passes the minimum roll count.
 */
function sessionFinding(totals: readonly number[]): SessionFinding | null {
  const rollCount = totals.length;
  const stats = computeRollStats(totals);

  const srr = ratioComparison(stats.srr, PROBABLE_SRR, rollCount);
  const bsr = ratioComparison(stats.bsr, PROBABLE_BSR, rollCount);
  if (!srr && !bsr) return null;

  return {
    kind: 'session',
    key: 'session:ratios',
    srr,
    bsr,
    sevenCount: stats.sevenCount,
  };
}

/**
 * SRR and BSR with their status, on par included. The recap quotes these; `sessionFinding` keeps
 * only the ones that stand out, for the screen's summary lines.
 */
export function sessionRatios(totals: readonly number[]): SessionRatios {
  const rollCount = totals.length;
  const stats = computeRollStats(totals);
  const ratio = (actual: number | null, probable: number): RatioStatus => ({
    observed: actual,
    expected: probable,
    status: compareToProbable(actual, probable, rollCount),
  });
  return {
    sevenCount: stats.sevenCount,
    srr: ratio(stats.srr, PROBABLE_SRR),
    bsr: ratio(stats.bsr, PROBABLE_BSR),
  };
}

function ratioComparison(actual: number | null, probable: number, rollCount: number): RatioComparison | null {
  const status = compareToProbable(actual, probable, rollCount);
  if (status === 'on-par') return null;
  return { observed: actual, expected: probable, direction: status };
}
