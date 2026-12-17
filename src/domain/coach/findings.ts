import { computeGroupStats } from '../group-stats';
import { computeHardWayStats } from '../hard-way-stats';
import { computeNumberStats } from '../number-stats';
import type { RollAnalysis } from '../roll';
import { compareToProbable, computeRollStats, PROBABLE_BSR, PROBABLE_SRR } from '../stats';

/** Fewest rolls before the coach says anything about a session. */
export const MIN_ROLLS = 36;

/** A subject is only eligible once its expected count reaches this, so the normal approximation holds. */
export const MIN_EXPECTED_COUNT = 5;

/** Stricter than the 2 SD bounds on the Stats screen, to limit false alarms across ~30 comparisons. */
export const Z_THRESHOLD = 2.5;

/** Most subject findings shown at once. */
export const MAX_FINDINGS = 3;

/** The per-roll fields the engine reads. `analyzeRoll` output satisfies this. */
export type RollInput = Pick<RollAnalysis, 'total' | 'hardWay'>;

export type FindingKind = 'number' | 'group' | 'hard-way' | 'session';

/** `above` means the observed value is higher than expected, `below` lower. */
export type Direction = 'above' | 'below';

export type Finding = {
  kind: FindingKind;
  /** Stable identifier, for example `number:7`, `group:across`, `session:srr`. */
  key: string;
  /** Name as the Stats screen shows it. */
  label: string;
  /** Dice totals this finding covers. Empty for session findings. */
  totals: readonly number[];
  direction: Direction;
  /**
   * For number, group and hard-way findings: the count of rolls.
   * For session findings: the ratio (SRR or BSR).
   */
  observed: number;
  /** Count or ratio expected, to match `observed`. */
  expected: number;
  /** Standard score against the binomial expectation. Null for session findings. */
  z: number | null;
};

export type CoachReport =
  | { status: 'insufficient-rolls'; rollCount: number; minRolls: number }
  | { status: 'ok'; rollCount: number; findings: Finding[] };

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

  const subjects: Finding[] = [
    ...computeNumberStats(totals).flatMap((row) => {
      const f = subjectFinding({
        kind: 'number',
        key: `number:${row.total}`,
        label: String(row.total),
        totals: [row.total],
        observed: row.tossed,
        p: row.ways / 36,
        n: rollCount,
      });
      return f ? [f] : [];
    }),
    ...computeGroupStats(totals).flatMap((g) => {
      const f = subjectFinding({
        kind: 'group',
        key: `group:${g.id}`,
        label: g.name,
        totals: g.totals,
        observed: g.tossed,
        p: g.expectedPercent,
        n: rollCount,
      });
      return f ? [f] : [];
    }),
    ...computeHardWayStats(hardWays).flatMap((h) => {
      const f = subjectFinding({
        kind: 'hard-way',
        key: `hard-way:${h.id}`,
        label: h.name,
        totals: [h.total],
        observed: h.tossed,
        p: h.expectedPercent,
        n: rollCount,
      });
      return f ? [f] : [];
    }),
  ];

  const kept = rankAndCap(pruneRedundant(subjects));
  const findings = kept.length > 0 ? kept : sessionFindings(totals);

  return { status: 'ok', rollCount, findings };
}

type SubjectInput = {
  kind: FindingKind;
  key: string;
  label: string;
  totals: readonly number[];
  observed: number;
  /** Probability of one roll landing in the subject. */
  p: number;
  n: number;
};

/** Returns a finding only if the subject is eligible (enough expected rolls) and clears the z threshold. */
function subjectFinding(s: SubjectInput): Finding | null {
  const expected = s.n * s.p;
  if (expected < MIN_EXPECTED_COUNT) return null;

  const sd = Math.sqrt(s.n * s.p * (1 - s.p));
  const z = (s.observed - expected) / sd;
  if (Math.abs(z) < Z_THRESHOLD) return null;

  return {
    kind: s.kind,
    key: s.key,
    label: s.label,
    totals: s.totals,
    direction: z > 0 ? 'above' : 'below',
    observed: s.observed,
    expected,
    z,
  };
}

/**
 * Removes findings that repeat another finding:
 * 1. Displacement: with a fixed number of rolls, a total running hot takes share from the rest,
 *    so if any number is above expectation, below-expectation findings are its mirror image.
 * 2. Specific over general: a group or hard way is dropped when a kept number of the same
 *    direction lies inside it (Across is dropped when 6 is above; World is dropped when 7 is above).
 */
function pruneRedundant(subjects: Finding[]): Finding[] {
  const hasAboveNumber = subjects.some((f) => f.kind === 'number' && f.direction === 'above');
  const afterDisplacement = hasAboveNumber ? subjects.filter((f) => f.direction === 'above') : subjects;

  const keptNumbers = afterDisplacement.filter((f) => f.kind === 'number');
  return afterDisplacement.filter((f) => {
    if (f.kind === 'number') return true;
    return !keptNumbers.some((n) => n.direction === f.direction && f.totals.includes(n.totals[0]));
  });
}

/** Strongest first, by |z|, then key so the order is stable. Capped at MAX_FINDINGS. */
function rankAndCap(findings: Finding[]): Finding[] {
  return [...findings]
    .sort((a, b) => Math.abs(b.z ?? 0) - Math.abs(a.z ?? 0) || a.key.localeCompare(b.key))
    .slice(0, MAX_FINDINGS);
}

/**
 * Session-level findings (SRR, BSR) are reported only when no subject finding survived.
 * They are aggregates of the same numbers, so they would repeat a subject finding. At most one
 * is returned: the one furthest from its probable value, relative to that value.
 */
function sessionFindings(totals: readonly number[]): Finding[] {
  const rollCount = totals.length;
  const stats = computeRollStats(totals);
  const candidates: { key: string; label: string; actual: number | null; probable: number }[] = [
    { key: 'session:srr', label: 'SRR', actual: stats.srr, probable: PROBABLE_SRR },
    { key: 'session:bsr', label: 'BSR', actual: stats.bsr, probable: PROBABLE_BSR },
  ];

  const notable = candidates.flatMap((c): Finding[] => {
    // No seven yet means SRR and BSR are undefined, so there is nothing to compare.
    if (c.actual == null) return [];
    const status = compareToProbable(c.actual, c.probable, rollCount);
    if (status === 'on-par') return [];
    return [
      {
        kind: 'session',
        key: c.key,
        label: c.label,
        totals: [],
        direction: status,
        observed: c.actual,
        expected: c.probable,
        z: null,
      },
    ];
  });

  const relativeDeviation = (f: Finding) => Math.abs(f.observed - f.expected) / f.expected;
  return notable.sort((a, b) => relativeDeviation(b) - relativeDeviation(a)).slice(0, 1);
}
