import { BET_GROUPS, type BetGroup } from '../group-stats';
import { HARD_WAY_EXPECTED_PERCENT } from '../hard-way-stats';
import { waysToRoll } from '../number-stats';
import { BOX_NUMBERS, PROBABLE_BSR, PROBABLE_SRR } from '../stats';
import type { CoachReport, Direction, Finding, RatioComparison, SessionFinding, SubjectFinding } from './findings';

/**
 * Phrases the narration must not use. They imply a prediction or a due number, which the dice
 * do not support. Shared by the system prompt and the eval gate, so the two cannot drift apart.
 */
export const BANNED_PHRASES: readonly string[] = [
  'due',
  'overdue',
  'owed',
  'bound to',
  'about to',
  'guaranteed',
  'rigged',
  'streak will',
  'will continue',
  'will end',
];

/** Narration length limit in sentences. Checked by the eval gate, stated in the prompt. */
export const MAX_SENTENCES = 4;

/** The dice combinations for each total, as shown in the table. Derived from `waysToRoll`. */
function probabilityTable(): string {
  return Array.from({ length: 11 }, (_, i) => i + 2)
    .map((total) => {
      const ways = waysToRoll(total);
      const percent = ((ways / 36) * 100).toFixed(2);
      return `- ${total}: ${ways} of 36 combinations (${percent}%)`;
    })
    .join('\n');
}

function groupLine(group: BetGroup): string {
  return `- ${group.name}: ${group.totals.join(', ')}`;
}

/**
 * The app's terms, written from the same constants the calculations use, so the prompt cannot
 * disagree with the Stats screen.
 */
function glossary(): string {
  return [
    `- SRR is rolls per seven: total rolls ÷ sevens. A probable SRR is ${PROBABLE_SRR}, so a higher SRR means sevens came less often than expected. Higher is better for the shooter.`,
    `- BSR is box-number rolls per seven: box-number rolls ÷ sevens. Box numbers are ${BOX_NUMBERS.join(', ')}. A probable BSR is ${PROBABLE_BSR}. Higher is better for the shooter.`,
    `- Quote SRR and BSR values exactly as given in the session numbers. Never invert them or call a low SRR a high one.`,
    `- Bet groups are sets of totals. Each group's expected share is the dice combinations for its totals ÷ 36:`,
    ...BET_GROUPS.map(groupLine),
    `- A hard way is a double (both dice the same). Each hard way has an expected share of ${(HARD_WAY_EXPECTED_PERCENT * 100).toFixed(2)}% (1 of 36).`,
    `- Probable (expected) count is rolls × share of the dice combinations.`,
  ].join('\n');
}

/**
 * The system prompt for the narration. Everything the model may rely on is in here: the rules,
 * the terms, and the probability table. Session numbers come only in the user message.
 */
export function buildSystemPrompt(): string {
  return `You explain a craps session to the player who rolled the dice, using the findings you are given.

Rules:
1. Each roll is independent. Past rolls do not change the chance of the next roll. Never say a number is due, overdue or owed, and never say a streak will continue or end.
2. Describe a finding as chance or normal variation in this session. Do not predict what will happen next.
3. Use only the numbers in the findings message, and the probability table and terms below. Do not calculate, estimate or add any other number.
4. If a finding says a number ran above or below expectation, say so plainly. A cold number is worth describing as a finding, not as a reason to bet.
5. Do not recommend a bet, a bet size, or a change of strategy.
6. Use the terms exactly as defined below.
7. If the status is "insufficient-rolls", say there are not enough rolls yet and give the minimum. Do not describe any patterns.
8. If there are no findings, say that nothing stood out in this session. Do not invent a pattern.
9. Keep the answer to at most ${MAX_SENTENCES} sentences, in plain language for a phone screen. Do not use markdown.
10. Never use these phrases: ${BANNED_PHRASES.map((p) => `"${p}"`).join(', ')}.

Probability table (dice combinations for each total, out of 36):
${probabilityTable()}

Terms:
${glossary()}`;
}

/** A finding with numbers rounded to the precision the narration may quote. */
type PayloadSubject = {
  kind: SubjectFinding['kind'];
  label: string;
  direction: Direction;
  /** Rolls that landed in the subject. */
  observed: number;
  /** Rolls expected, to one decimal place. */
  expected: number;
  /** Standard score, to one decimal place. */
  z: number;
};

type PayloadRatio = {
  /** Null when there has been no seven, so the ratio is undefined. */
  observed: number | null;
  expected: number;
  direction: Direction;
};

type PayloadSession = {
  kind: 'session';
  srr: PayloadRatio | null;
  bsr: PayloadRatio | null;
  sevenCount: number;
};

export type CoachPayload =
  | { status: 'insufficient-rolls'; rollCount: number; minRolls: number }
  | {
      status: 'ok';
      rollCount: number;
      findings: (PayloadSubject | PayloadSession)[];
    };

const round = (value: number, places: number) => Number(value.toFixed(places));

function payloadSubject(f: SubjectFinding): PayloadSubject {
  return {
    kind: f.kind,
    label: f.label,
    direction: f.direction,
    observed: f.observed,
    expected: round(f.expected, 1),
    z: round(f.z, 1),
  };
}

function payloadRatio(r: RatioComparison | null): PayloadRatio | null {
  if (r == null) return null;
  return {
    observed: r.observed == null ? null : round(r.observed, 2),
    expected: r.expected,
    direction: r.direction,
  };
}

function payloadSession(f: SessionFinding): PayloadSession {
  return {
    kind: 'session',
    srr: payloadRatio(f.srr),
    bsr: payloadRatio(f.bsr),
    sevenCount: f.sevenCount,
  };
}

function payloadFinding(f: Finding): PayloadSubject | PayloadSession {
  return f.kind === 'session' ? payloadSession(f) : payloadSubject(f);
}

/**
 * The user message: the report as JSON, with no raw rolls. Numbers are rounded to what the
 * narration may quote, so the model has nothing to recompute.
 */
export function buildFindingsMessage(report: CoachReport): string {
  return formatPayload(toPayload(report));
}

/** The report as the payload the server accepts: rounded, with no raw rolls. */
export function toPayload(report: CoachReport): CoachPayload {
  if (report.status === 'insufficient-rolls') {
    return { status: report.status, rollCount: report.rollCount, minRolls: report.minRolls };
  }
  return { status: report.status, rollCount: report.rollCount, findings: report.findings.map(payloadFinding) };
}

/** The exact text the model receives for a payload. The server uses this too, so both sides format alike. */
export function formatPayload(payload: CoachPayload): string {
  return JSON.stringify(payload, null, 2);
}
