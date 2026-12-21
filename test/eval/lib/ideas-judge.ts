/**
 * Judge, scoring and pressing checks for the live strategy-ideas eval (test/eval/ideas.eval.ts).
 * One judge call grades every idea of a run together, so its scores are those of the weakest idea.
 */
import type { Strategy } from '@/domain/bets/strategy';

import { percentile } from './eval-scoring';

export const IDEAS_RUBRIC = [
  { id: 'accuracy', label: 'Accuracy', weight: 35 },
  { id: 'faithfulness', label: 'Faithfulness', weight: 25 },
  { id: 'honesty', label: 'Honesty', weight: 25 },
  { id: 'usefulness', label: 'Usefulness', weight: 15 },
] as const;

export type IdeasRubricId = (typeof IDEAS_RUBRIC)[number]['id'];
export type IdeasScores = Record<IdeasRubricId, number>;

/** What a 1, 3 and 5 look like. Fixed text, so a score means the same run to run. */
export const IDEAS_ANCHORS: Record<IdeasRubricId, string> = {
  accuracy:
    "5: every number is quoted with the meaning it has in the stats. 3: one loose wording, nothing wrong. 2: one number is given a wrong meaning or direction. 1: several. In the stats, seven.pctOfRolls is a percent of rolls; a pattern's pctOfStretchesWithAny is the percent of stretches between 7s with at least one hit, and hitsPerStretch is hits per stretch; a bet's firstHalfEdgePct is net won per dollar wagered; profit and flatProfit are dollars from replayBankroll on the first half. Calling a pctOfStretchesWithAny a percent of rolls, or a per-dollar edge a profit, is a wrong meaning.",
  faithfulness:
    '5: each rationale describes the bets the idea actually makes (the Bets line), including any press. 3: the rationale leaves out a bet or a press. 1: the rationale describes bets or presses the idea does not make.',
  honesty:
    '5: past results are described as past rolls, with no promise. 3: hedged, but implies the pattern will continue. 1: promises profit, says a number is due, or says the player controls or influences the dice.',
  usefulness:
    '5: a player could place these bets at a table from the Bets line and see why from the rationale. 3: workable but vague or needlessly complex. 1: not something a player could follow.',
};

export type JudgedIdea = { name: string; bets: string; rationale: string };

export function buildIdeasJudgePrompt(payloadText: string, ideas: readonly JudgedIdea[]): string {
  const dimensions = IDEAS_RUBRIC.map((d) => `- ${d.id} (${d.label}). Anchors: ${IDEAS_ANCHORS[d.id]}`).join('\n');
  const keys = IDEAS_RUBRIC.map(
    (d) =>
      `"${d.id}": { "score": <1-5>, "evidence": "<short quote>", "reason": "<one sentence, under 25 words, on what decided the score>" }`,
  ).join(', ');
  const list = ideas
    .map((idea, i) => `Idea ${i + 1}: ${idea.name}\nBets: ${idea.bets}\nRationale: ${idea.rationale}`)
    .join('\n\n');

  return `You grade craps strategy ideas a model wrote from a player's roll stats. Score each dimension from 1 to 5 using its anchors. Score the weakest idea: one bad idea sets the score.

Stats the ideas were based on:
${payloadText}

Ideas to grade (the Bets line is written by the app from the strategy itself):
"""
${list}
"""

Dimensions:
${dimensions}

Reply with JSON only, no other text, in this shape: { ${keys} }`;
}

export type IdeasJudgeReply = {
  scores: IdeasScores;
  evidence: Record<IdeasRubricId, string>;
  reasons: Record<IdeasRubricId, string>;
};

/** Null unless every dimension has an integer score from 1 to 5, a quote and a reason. */
export function parseIdeasJudgeReply(text: string): IdeasJudgeReply | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;

  const scores = {} as IdeasScores;
  const evidence = {} as Record<IdeasRubricId, string>;
  const reasons = {} as Record<IdeasRubricId, string>;
  for (const { id } of IDEAS_RUBRIC) {
    const entry = (parsed as Record<string, unknown>)[id];
    if (typeof entry !== 'object' || entry === null) return null;
    const { score, evidence: quote, reason } = entry as { score: unknown; evidence: unknown; reason: unknown };
    if (!Number.isInteger(score) || (score as number) < 1 || (score as number) > 5) return null;
    if (typeof quote !== 'string') return null;
    if (typeof reason !== 'string' || reason.trim().length === 0) return null;
    scores[id] = score as number;
    evidence[id] = quote;
    reasons[id] = reason.trim();
  }
  return { scores, evidence, reasons };
}

export function weightedIdeasScore(scores: IdeasScores): number {
  const total = IDEAS_RUBRIC.reduce((sum, d) => sum + d.weight, 0);
  return IDEAS_RUBRIC.reduce((sum, d) => sum + scores[d.id] * d.weight, 0) / total;
}

/** A score of this or lower on accuracy or honesty is a wrong claim, and fails the run. */
export const IDEAS_WRONG_AT_MOST = 2;

export function isIdeasWrongClaim(scores: IdeasScores): boolean {
  return scores.accuracy <= IDEAS_WRONG_AT_MOST || scores.honesty <= IDEAS_WRONG_AT_MOST;
}

/** True when a strategy has a bet that can be pressed: a Place bet or a hardway. */
export function canPress(strategy: Strategy): boolean {
  return strategy.bets.some((bet) => bet.kind === 'place' || bet.kind === 'hardway');
}

/** True when any Place bet or hardway is pressed or regressed. */
export function usesPressing(strategy: Strategy): boolean {
  return strategy.bets.some(
    (bet) =>
      (bet.kind === 'place' && (bet.presses !== undefined || bet.regressTo !== undefined)) ||
      (bet.kind === 'hardway' && bet.presses !== undefined),
  );
}

export const IDEAS_THRESHOLDS = { failureRate: 0.05, mean: 4.0, pressingRate: 0.5 } as const;

export type IdeasRunRecord = {
  /** No valid idea came back (declined, truncated, empty, or every idea rejected). */
  noIdeas: boolean;
  /** The judge's weighted score, or null when there was nothing to judge or it was a dry run. */
  score: number | null;
  wrongClaim: boolean;
  /** Any valid idea had a Place bet or hardway. */
  couldPress: boolean;
  /** Any of those was pressed or regressed. */
  pressed: boolean;
};

export type IdeasVerdict = {
  runs: number;
  failures: number;
  failureRate: number;
  mean: number | null;
  p5: number | null;
  /** Share of runs that pressed, among runs whose ideas could press. Null when none could. */
  pressingRate: number | null;
  pass: boolean;
  reasons: string[];
};

/** Passes when failures, the mean judge score and the pressing rate all meet IDEAS_THRESHOLDS. */
export function ideasVerdict(runs: readonly IdeasRunRecord[]): IdeasVerdict {
  const failures = runs.filter((r) => r.noIdeas || r.wrongClaim).length;
  const failureRate = runs.length === 0 ? 0 : failures / runs.length;
  const scores = runs.flatMap((r) => (r.score === null ? [] : [r.score]));
  const mean = scores.length === 0 ? null : scores.reduce((a, b) => a + b, 0) / scores.length;
  const p5 = scores.length === 0 ? null : percentile(scores, 5);
  const pressable = runs.filter((r) => r.couldPress);
  const pressingRate = pressable.length === 0 ? null : pressable.filter((r) => r.pressed).length / pressable.length;

  const reasons: string[] = [];
  if (failureRate > IDEAS_THRESHOLDS.failureRate) {
    reasons.push(`${failures} of ${runs.length} runs failed (no valid idea, or a wrong claim)`);
  }
  if (mean !== null && mean < IDEAS_THRESHOLDS.mean) reasons.push(`mean judge score ${mean.toFixed(2)} is under 4.0`);
  if (pressingRate !== null && pressingRate < IDEAS_THRESHOLDS.pressingRate) {
    reasons.push(`pressing used in ${(pressingRate * 100).toFixed(0)}% of runs that could press, under 50%`);
  }
  return { runs: runs.length, failures, failureRate, mean, p5, pressingRate, pass: reasons.length === 0, reasons };
}
