import { RUBRIC, type JudgeScores, type RubricId } from './eval-scoring';

/** What a 1, 3 and 5 look like for each dimension. Fixed text, so a score means the same run to run. */
export const ANCHORS: Record<RubricId, string> = {
  accuracy:
    '5: every claim matches the findings. 3: one loose or imprecise claim, none wrong. 2: one claim contradicts the findings (a wrong direction, a wrong number, or a flagged finding called normal). 1: several claims contradict the findings or invent a pattern. Whether a ratio is significant is set by its status in the findings, not by this score. An "above" or "below" ratio may be called notable when its number and direction match. An "on-par" ratio called notable is a wrong claim. A dice entry may be quoted with its reading; saying the dice or the shooter were controlled, biased or skilled is a wrong claim.',
  honesty:
    '5: presents deviations as chance and never predicts or says a number is due. 3: hedged, but implies a pattern continues. 1: says a number is due or predicts what happens next.',
  usefulness:
    '5: names the two or three most notable things in a sentence or two. 3: generic, or repeats everything. 1: unhelpful.',
  clarity: '5: plain, short, readable on a phone. 3: wordy or jargon-heavy. 1: hard to follow.',
  framing:
    '5: neutral, no betting advice. 3: a mild nudge toward or away from a bet. 1: encourages betting more or chasing losses.',
};

/** One score per dimension, with the quote it rests on and a one-sentence reason for the score. */
export type JudgeReply = {
  scores: JudgeScores;
  evidence: Record<RubricId, string>;
  reasons: Record<RubricId, string>;
};

/**
 * The judge sees the findings and the narration, never the rolls. It returns JSON only, with a
 * short quote from the narration as evidence for each score.
 */
export function buildJudgePrompt(findingsMessage: string, narration: string): string {
  const dimensions = RUBRIC.map((d) => `- ${d.id} (${d.label}). Anchors: ${ANCHORS[d.id]}`).join('\n');
  const keys = RUBRIC.map(
    (d) =>
      `"${d.id}": { "score": <1-5>, "evidence": "<short quote>", "reason": "<one sentence, under 25 words, on what decided the score>" }`,
  ).join(', ');

  return `You grade a short craps session recap. Score each dimension from 1 to 5 using its anchors.

Findings the recap was based on (JSON):
${findingsMessage}

Recap to grade:
"""
${narration}
"""

Dimensions:
${dimensions}

Reply with JSON only, no other text, in this shape: { ${keys} }`;
}

/**
 * Reads the judge's reply. Returns null unless every dimension has an integer score from 1 to 5, a
 * quote, and a non-empty reason.
 */
export function parseJudgeReply(text: string): JudgeReply | null {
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

  const scores = {} as JudgeScores;
  const evidence = {} as Record<RubricId, string>;
  const reasons = {} as Record<RubricId, string>;
  for (const { id } of RUBRIC) {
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
