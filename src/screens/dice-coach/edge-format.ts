import type { EdgeRow, EdgeVerdict, HalfResult } from '@/domain/coach/edge/edge-table';
import { REPLAY_BANKROLL } from '@/domain/coach/edge/config';
import type { PatternReport } from '@/domain/coach/edge/patterns';
import type { PressRow } from '@/domain/coach/edge/press-variants';
import type { ReplayBoth, ReplayResult } from '@/domain/coach/edge/replay';

/** How many bets the card lists. Any that held up come first. */
export const SHOWN_BETS = 5;

export const VERDICT_LABELS: Record<EdgeVerdict, string> = {
  'held-up': 'Held up',
  'no-edge': 'Matched chance',
  'insufficient-rolls': 'Not enough rolls',
};

/**
 * A row's lines read as one accessibility label, so VoiceOver and UI tests get the whole row and not
 * only its title. Each line ends with a full stop unless it already ends a sentence; empty lines are left out.
 */
export function spokenLabel(lines: readonly (string | undefined)[]): string {
  return lines
    .filter((line): line is string => !!line)
    .map((line) => (/[.!?]$/.test(line) ? line : `${line}.`))
    .join(' ');
}

/** A signed percent with one decimal, such as +4.2% or -11.1%. */
export function signedPct(value: number): string {
  const rounded = Math.round(value * 1000) / 10;
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)}%`;
}

/** The player's result on one half, as a signed percent of the money wagered. */
export const halfText = (half: HalfResult) => (half.playerEdge === null ? 'no bets' : signedPct(half.playerEdge));

/** One line of numbers for a bet or idea: what the house keeps on fair dice, then the two halves. */
export function resultLine(fairHouseEdge: number, firstHalf: HalfResult, heldOut: HalfResult): string {
  return `House edge on fair dice ${(fairHouseEdge * 100).toFixed(2)}% · Your first half ${halfText(firstHalf)} · Held-out half ${halfText(heldOut)}`;
}

/** Bets to show: those that held up, then the best first-half results, up to SHOWN_BETS. */
export function shownRows(rows: readonly EdgeRow[]): EdgeRow[] {
  const held = rows.filter((r) => r.verdict === 'held-up');
  const rest = rows.filter((r) => r.verdict !== 'held-up');
  return [...held, ...rest].slice(0, Math.max(SHOWN_BETS, held.length));
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const pct = (value: number) => `${Math.round(value * 1000) / 10}%`;

/**
 * Lines about numbers between 7s: always 6 or 8 (the bet players ask about most), then the two
 * subjects furthest from fair dice. Each states the fair value next to the player's.
 */
export function betweenSevensLines(report: PatternReport): string[] {
  if (report.stretches === 0) return [];
  const pair = report.subjects.find((s) => s.id === 'pair-6-8');
  const others = report.subjects
    .filter((s) => s.id !== 'pair-6-8' && s.shareZ !== null)
    .sort((a, b) => Math.abs(b.shareZ ?? 0) - Math.abs(a.shareZ ?? 0))
    .slice(0, 2);
  return [pair, ...others]
    .filter((s) => s !== undefined)
    .map(
      (s) =>
        `${capitalize(s.label)} before the 7: ${pct(s.shareWithAny)} of stretches (fair dice: ${pct(s.fairShareWithAny)}), ` +
        `${s.meanPerStretch.toFixed(2)} per stretch (fair: ${s.fairMeanPerStretch.toFixed(2)})`,
    );
}

/** Whole dollars with thousands separators, such as $2,340. */
export function dollars(amount: number): string {
  return `$${Math.abs(Math.round(amount))
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
}

/** A signed dollar amount, such as +$340 or -$1,200. */
export const signedDollars = (amount: number) => `${amount > 0 ? '+' : amount < 0 ? '-' : ''}${dollars(amount)}`;

const replayPart = (name: string, result: ReplayResult) =>
  result.busted
    ? `${name} busted on roll ${result.bustRoll} (${signedDollars(result.profit)})`
    : `${name} ends ${dollars(result.ending)} (${signedDollars(result.profit)})`;

/**
 * Where a REPLAY_BANKROLL bankroll ended on the whole session and on the held-out half, such as
 * "On $2,000 at a $25 table: whole session ends $2,340 (+$340) · held-out half ends $2,120 (+$120)".
 */
export function replayLine(replay: ReplayBoth, tableMinimum: number): string {
  return (
    `On ${dollars(REPLAY_BANKROLL)} at a ${dollars(tableMinimum)} table: ` +
    `${replayPart('whole session', replay.whole)} · ${replayPart('held-out half', replay.heldOut)}`
  );
}

/** How many pressed bets the card lists: the best style of each. */
export const SHOWN_PRESSES = 5;

/**
 * A pressed bet on both halves from REPLAY_BANKROLL, such as
 * "On $2,000: first half ends $2,610 (+$610) · held-out half ends $2,240 (+$240)".
 */
export function pressLine(row: PressRow): string {
  return (
    `On ${dollars(REPLAY_BANKROLL)}: ${replayPart('first half', row.firstHalf)} · ` +
    `${replayPart('held-out half', row.heldOut)}`
  );
}

/** The same bet flat on the held-out half, and what pressing added or cost there. */
export function flatComparisonLine(row: PressRow): string {
  const difference = row.heldOut.profit - row.flatHeldOut.profit;
  const effect =
    difference > 0
      ? `pressing added ${dollars(difference)}`
      : difference < 0
        ? `pressing cost ${dollars(difference)}`
        : 'pressing made no difference';
  return `Flat on the held-out half: ${signedDollars(row.flatHeldOut.profit)}, so ${effect}`;
}
