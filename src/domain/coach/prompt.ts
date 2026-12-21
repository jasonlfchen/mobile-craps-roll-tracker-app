import { BET_GROUPS, type BetGroup } from '../group-stats';
import { HARD_WAY_EXPECTED_PERCENT } from '../hard-way-stats';
import { waysToRoll } from '../number-stats';
import { BOX_NUMBERS, PROBABLE_BSR, PROBABLE_SRR, type ProbableStatus } from '../stats';
import type { InfluenceLabel } from '../dice-influence';
import type { CoachReport, Direction, RatioStatus, SessionRatios, SubjectFinding } from './findings';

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
    `- BSR is box-number rolls per seven: box-number rolls ÷ sevens. Box numbers are ${BOX_NUMBERS.join(', ')}. A probable BSR is ${PROBABLE_BSR}, so a higher BSR means more box-number rolls per seven than expected. Higher is better for the shooter.`,
    `- Quote SRR and BSR values exactly as given in the session numbers. Never invert them or call a low SRR a high one.`,
    `- A ratio's status is "above", "below" or "on-par" against its probable value. "on-par" means ordinary variation, not a pattern. An "above" or "below" ratio can stand out, as long as its value and direction are quoted exactly.`,
    `- Bet groups are sets of totals. Each group's expected share is the dice combinations for its totals ÷ 36:`,
    ...BET_GROUPS.map(groupLine),
    `- A hard way is a double (both dice the same). Each hard way has an expected share of ${(HARD_WAY_EXPECTED_PERCENT * 100).toFixed(2)}% (1 of 36).`,
    `- Probable (expected) count is rolls × share of the dice combinations.`,
    `- The dice entry, when present, is a dice-influence test on the face pairs, with dice 1 and dice 2 treated alike. It says whether the pairs are spread unevenly. It does not say why. Its "reading" is the text to use.`,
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
2. Describe each item in \`findings\`, and only those, as a result that stood out from what chance usually produces in this session. Do not call a finding normal or ordinary variation: a flagged result is unusual, even when it does not predict anything. Do not predict what will happen next.
3. Use only the numbers in the findings message, and the probability table and terms below. Do not calculate, estimate or add any other number.
4. If a finding says a number ran above or below expectation, say so plainly. A cold number is worth describing as a finding, not as a reason to bet.
5. Do not recommend a bet, a bet size, or a change of strategy.
6. Use the terms exactly as defined below.
7. If the status is "insufficient-rolls", say there are not enough rolls yet and give the minimum. Do not describe any patterns.
8. Always give SRR and BSR from the session numbers, with their values, even when nothing else stood out. A ratio with status "above" or "below" may be described as standing out from what chance usually produces, using its exact value and its reading. A ratio with status "on-par" is ordinary: do not call it notable. Use each ratio's "reading" as written: do not work out a direction yourself. If \`findings\` is empty, say that no number, bet group or hard way stood out other than any ratio described above. Do not invent a pattern.
9. Keep the answer to at most ${MAX_SENTENCES} sentences, in plain language for a phone screen. Do not use markdown. This limit is hard: merge sentences rather than exceed it.
10. Never use these phrases: ${BANNED_PHRASES.map((p) => `"${p}"`).join(', ')}.
11. Mention dice only when the findings message has a dice entry. If it has none, say nothing about dice, faces or the dice test. When it has one, use its reading as written, added to an existing sentence about the session numbers or a finding. Never say the dice or the shooter were controlled, biased or skilled.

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
  status: RatioStatus['status'];
};

/** SRR and BSR for the session. Always sent, so the recap can quote both, on par or not. */
type PayloadSession = {
  sevenCount: number;
  srr: PayloadRatio;
  bsr: PayloadRatio;
};

/**
 * The dice-influence result, sent only when the spread is unusual. A random spread is not sent, so the
 * recap says nothing about dice when there is nothing to say.
 */
export type PayloadDice = {
  p: number;
  label: Exclude<InfluenceLabel, 'random'>;
};

export type CoachPayload =
  | { status: 'insufficient-rolls'; rollCount: number; minRolls: number }
  | {
      status: 'ok';
      rollCount: number;
      session: PayloadSession;
      findings: PayloadSubject[];
      dice?: PayloadDice;
    };

/** The plain reading of a dice label, written in code. It says what the test shows, and no more. */
export function diceReading(label: Exclude<InfluenceLabel, 'random'>): string {
  if (label === 'influence')
    return 'the face pairs were spread unevenly, an influence signal. This shows the spread, not what caused it';
  return 'the face pairs were spread somewhat unevenly, a possible influence. This shows the spread, not what caused it';
}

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

function payloadRatio(r: RatioStatus): PayloadRatio {
  return {
    observed: r.observed == null ? null : round(r.observed, 2),
    expected: r.expected,
    status: r.status,
  };
}

function payloadSession(ratios: SessionRatios): PayloadSession {
  return {
    sevenCount: ratios.sevenCount,
    srr: payloadRatio(ratios.srr),
    bsr: payloadRatio(ratios.bsr),
  };
}

/**
 * The user message: the report as JSON, with no raw rolls. Numbers are rounded to what the
 * narration may quote, so the model has nothing to recompute.
 */
export function buildFindingsMessage(report: CoachReport): string {
  return formatPayload(toPayload(report));
}

/**
 * The report as the payload the server accepts: rounded, with no raw rolls. The session ratios go
 * in `session`; `findings` holds only the subjects, so the ratio is not sent twice.
 */
export function toPayload(report: CoachReport): CoachPayload {
  if (report.status === 'insufficient-rolls') {
    return { status: report.status, rollCount: report.rollCount, minRolls: report.minRolls };
  }
  const subjects = report.findings.filter((f): f is SubjectFinding => f.kind !== 'session');
  const dice = report.dice;
  const sentDice: PayloadDice | undefined =
    dice?.status === 'ok' && dice.label !== 'random' ? { p: round(dice.p, 4), label: dice.label } : undefined;
  return {
    status: report.status,
    rollCount: report.rollCount,
    session: payloadSession(report.ratios),
    findings: subjects.map(payloadSubject),
    ...(sentDice ? { dice: sentDice } : {}),
  };
}

/**
 * The plain reading of one ratio, written in code so the model only quotes it. A higher BSR means
 * more box-number rolls per seven; a model that works the direction out itself has read it backwards.
 */
export function ratioReading(kind: 'srr' | 'bsr', ratio: { observed: number | null; status: ProbableStatus }): string {
  if (ratio.observed == null) return 'no seven has come up yet, so the ratio is not defined';
  if (kind === 'srr') {
    if (ratio.status === 'above') return 'more rolls per seven than expected, so sevens came less often';
    if (ratio.status === 'below') return 'fewer rolls per seven than expected, so sevens came more often';
    return 'about as many rolls per seven as expected';
  }
  if (ratio.status === 'above') return 'more box-number rolls per seven than expected';
  if (ratio.status === 'below') return 'fewer box-number rolls per seven than expected';
  return 'about as many box-number rolls per seven as expected';
}

/** A ratio as the model reads it: the payload's fields plus the reading. */
type ModelRatio = PayloadRatio & { reading: string };

/**
 * The exact text the model receives for a payload. The readings are added here, from the validated
 * status, so the client never supplies them. The server uses this too, so both sides format alike.
 */
export function formatPayload(payload: CoachPayload): string {
  if (payload.status !== 'ok') return JSON.stringify(payload, null, 2);
  const withReading = (kind: 'srr' | 'bsr', r: PayloadRatio): ModelRatio => ({
    ...r,
    reading: ratioReading(kind, r),
  });
  const { dice, ...rest } = payload;
  const model = {
    ...rest,
    session: {
      sevenCount: payload.session.sevenCount,
      srr: withReading('srr', payload.session.srr),
      bsr: withReading('bsr', payload.session.bsr),
    },
    ...(dice ? { dice: { ...dice, reading: diceReading(dice.label) } } : {}),
  };
  return JSON.stringify(model, null, 2);
}
