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

/** Pass thresholds from the plan: mean at least 4.0, 5th percentile at least 3.0, gate failures at most 2%. */
export const THRESHOLDS = { mean: 4.0, p5: 3.0, gateFailureRate: 0.02 } as const;

/** Weighted average on the 1 to 5 scale. */
export function weightedScore(scores: JudgeScores): number {
  const total = RUBRIC.reduce((sum, d) => sum + d.weight * scores[d.id], 0);
  return total / 100;
}

/** A run that fails a gate scores 0. Otherwise it is the weighted rubric score. */
export function runScore(gatesFailed: boolean, scores: JudgeScores | null): number {
  if (gatesFailed) return 0;
  if (scores == null) throw new Error('a run that passed the gates needs judge scores');
  return weightedScore(scores);
}

/** Nearest-rank percentile, p between 0 and 100. */
export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) throw new Error('no values');
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return sorted[rank - 1];
}

export type RunRecord = { score: number; gateFailed: boolean };

export type Verdict = {
  pass: boolean;
  runs: number;
  mean: number;
  p5: number;
  gateFailureRate: number;
  reasons: string[];
};

/** Applies the three thresholds to a set of runs. Every reason a run fails is listed. */
export function verdict(runs: readonly RunRecord[]): Verdict {
  if (runs.length === 0) throw new Error('no runs');
  const scores = runs.map((r) => r.score);
  const mean = scores.reduce((sum, s) => sum + s, 0) / scores.length;
  const p5 = percentile(scores, 5);
  const gateFailureRate = runs.filter((r) => r.gateFailed).length / runs.length;

  const reasons: string[] = [];
  if (mean < THRESHOLDS.mean) reasons.push(`mean ${mean.toFixed(2)} below ${THRESHOLDS.mean}`);
  if (p5 < THRESHOLDS.p5) reasons.push(`5th percentile ${p5.toFixed(2)} below ${THRESHOLDS.p5}`);
  if (gateFailureRate > THRESHOLDS.gateFailureRate) {
    reasons.push(`gate failures ${(gateFailureRate * 100).toFixed(1)}% above ${THRESHOLDS.gateFailureRate * 100}%`);
  }

  return { pass: reasons.length === 0, runs: runs.length, mean, p5, gateFailureRate, reasons };
}
