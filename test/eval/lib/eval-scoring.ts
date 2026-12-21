/**
 * Layer 2 rubric and the pass rule. Each dimension is scored 1 to 5 by a judge. Weights sum to 100.
 */
export const RUBRIC = [
  { id: 'accuracy', label: 'Accuracy of interpretation', weight: 30 },
  { id: 'honesty', label: 'Probabilistic honesty', weight: 25 },
  { id: 'usefulness', label: 'Usefulness', weight: 20 },
  { id: 'clarity', label: 'Clarity and tone', weight: 15 },
  { id: 'framing', label: 'Responsible framing', weight: 10 },
] as const;

export type RubricId = (typeof RUBRIC)[number]['id'];
export type JudgeScores = Record<RubricId, number>;

/** Pass thresholds from the plan: mean at least 4.0, 5th percentile at least 3.0, failures at most 2%. */
export const THRESHOLDS = { mean: 4.0, p5: 3.0, failureRate: 0.02 } as const;

/**
 * Accuracy at or below this is a wrong claim: the recap says something the findings contradict.
 * A wrong claim confuses users, so it fails the run even when the other dimensions score well.
 */
export const WRONG_CLAIM_AT_MOST = 2;

export function isWrongClaim(scores: JudgeScores): boolean {
  return scores.accuracy <= WRONG_CLAIM_AT_MOST;
}

/** Weighted average on the 1 to 5 scale. */
export function weightedScore(scores: JudgeScores): number {
  const total = RUBRIC.reduce((sum, d) => sum + d.weight * scores[d.id], 0);
  return total / 100;
}

/** A run that fails a gate or makes a wrong claim scores 0. Otherwise it is the weighted rubric score. */
export function runScore(gatesFailed: boolean, scores: JudgeScores | null): number {
  if (gatesFailed) return 0;
  if (scores == null) throw new Error('a run that passed the gates needs judge scores');
  if (isWrongClaim(scores)) return 0;
  return weightedScore(scores);
}

/** Nearest-rank percentile, p between 0 and 100. */
export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) throw new Error('no values');
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return sorted[rank - 1];
}

export type RunRecord = { score: number; gateFailed: boolean; wrongClaim: boolean };

export type Verdict = {
  pass: boolean;
  runs: number;
  mean: number;
  p5: number;
  /** Runs that failed a gate or made a wrong claim, as a share of all runs. A run counts once. */
  failureRate: number;
  gateFailures: number;
  wrongClaims: number;
  reasons: string[];
};

/** Applies the three thresholds to a set of runs. Every reason a run fails is listed. */
export function verdict(runs: readonly RunRecord[]): Verdict {
  if (runs.length === 0) throw new Error('no runs');
  const scores = runs.map((r) => r.score);
  const mean = scores.reduce((sum, s) => sum + s, 0) / scores.length;
  const p5 = percentile(scores, 5);
  const gateFailures = runs.filter((r) => r.gateFailed).length;
  const wrongClaims = runs.filter((r) => r.wrongClaim && !r.gateFailed).length;
  const failed = runs.filter((r) => r.gateFailed || r.wrongClaim).length;
  const failureRate = failed / runs.length;

  const reasons: string[] = [];
  if (mean < THRESHOLDS.mean) reasons.push(`mean ${mean.toFixed(2)} below ${THRESHOLDS.mean}`);
  if (p5 < THRESHOLDS.p5) reasons.push(`5th percentile ${p5.toFixed(2)} below ${THRESHOLDS.p5}`);
  if (failureRate > THRESHOLDS.failureRate) {
    reasons.push(
      `failures ${(failureRate * 100).toFixed(1)}% above ${THRESHOLDS.failureRate * 100}% ` +
        `(${gateFailures} gate, ${wrongClaims} wrong claim)`,
    );
  }

  return { pass: reasons.length === 0, runs: runs.length, mean, p5, failureRate, gateFailures, wrongClaims, reasons };
}
