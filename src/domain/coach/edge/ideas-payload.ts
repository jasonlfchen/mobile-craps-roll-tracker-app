import type { Face } from '../../dice';
import { diceInfluence } from '../../dice-influence';
import type { SimRoll } from '../../bets/simulate';
import type { EdgeTable } from './edge-table';
import { REPLAY_BANKROLL } from './config';
import { betweenSevens } from './patterns';
import { PRESS_STYLE_TEXT, type PressReport } from './press-variants';
import { replayProfit } from './replay';

/**
 * What the ideas model sees: stats from the first half of the log only. The held-out half, the
 * verdicts and the raw rolls never leave the device, so the model cannot fit its ideas to the rolls
 * they will be checked on.
 */
export type IdeasPayload = {
  /** Rolls in the first half. */
  rolls: number;
  tableMinimum: number;
  /** Bankroll each bet's profit was replayed from. */
  replayBankroll: number;
  /** Whether every roll has dice faces, so exact-pair hops can be checked. */
  hasFaces: boolean;
  seven: { rate: number; fairRate: number; z: number | null };
  patterns: IdeasPattern[];
  bets: IdeasBet[];
  /** The best press style of each of the top pressed bets on the first half. */
  presses: IdeasPress[];
  /** The face-pair spread test on the first half. Left out when it reads as random or faces are unknown. */
  dice?: { p: number; label: 'influence' | 'possible' };
};

export type IdeasPattern = {
  label: string;
  perStretch: number;
  fairPerStretch: number;
  sharePct: number;
  fairSharePct: number;
  z: number | null;
};

export type IdeasBet = {
  label: string;
  fairHouseEdgePct: number;
  /** Player edge on the first half: net won per dollar wagered, in percent. */
  firstHalfEdgePct: number;
  z: number | null;
  /** Dollars made replaying the bet alone on the first half, from REPLAY_BANKROLL at the table minimum. */
  profit: number;
  /** Whether that replay lost the whole bankroll. */
  busted: boolean;
};

export type IdeasPress = {
  /** The base bet, such as "Place 6" or "6 and 8". */
  bet: string;
  style: PressStyleText;
  /** First-half replay profit pressed this way, and whether it busted. */
  profit: number;
  busted: boolean;
  /** First-half replay profit of the same bet unpressed. */
  flatProfit: number;
};

type PressStyleText = (typeof PRESS_STYLE_TEXT)[keyof typeof PRESS_STYLE_TEXT];
const PRESS_STYLE_TEXTS: readonly string[] = Object.values(PRESS_STYLE_TEXT);

/** Upper bound on the request body, in characters. A full payload is a few thousand. */
export const MAX_IDEAS_PAYLOAD_CHARS = 12_000;
export const MAX_PATTERNS = 8;
export const MAX_BETS = 12;
/** Pressed bets sent: the best style of each, for the bets with the most first-half profit. */
export const MAX_PRESS_ROWS = 6;
/** Bets sent for the best first-half edge, then for the most first-half profit (no repeats). */
const BETS_BY_EDGE = 7;
const BETS_BY_PROFIT = 5;
/** Largest |profit| the payload accepts. A bust can overshoot the bankroll, but not by this much. */
const MAX_ABS_PROFIT = 10_000_000;

const MAX_ROLLS = 100_000;
const MAX_LABEL = 40;
const MAX_ABS_Z = 100;

const round = (value: number, places: number) => Number(value.toFixed(places));
const roundZ = (z: number | null) => (z === null ? null : round(z, 1));

/**
 * Builds the payload from the first half, the edge table and the press variants, already split by the
 * caller. Only first-half figures are copied from either.
 */
export function buildIdeasPayload(
  firstHalf: readonly SimRoll[],
  table: Extract<EdgeTable, { status: 'ok' }>,
  tableMinimum: number,
  press: PressReport | null = null,
): IdeasPayload {
  const report = betweenSevens(firstHalf.map((r) => ({ total: r.total, double: r.double === true })));
  const patterns = [...report.subjects]
    .filter((s) => s.shareZ !== null)
    .sort((a, b) => Math.abs(b.shareZ ?? 0) - Math.abs(a.shareZ ?? 0))
    .slice(0, MAX_PATTERNS)
    .map((s): IdeasPattern => ({
      label: s.label,
      perStretch: round(s.meanPerStretch, 2),
      fairPerStretch: round(s.fairMeanPerStretch, 2),
      sharePct: round(s.shareWithAny * 100, 1),
      fairSharePct: round(s.fairShareWithAny * 100, 1),
      z: roundZ(s.shareZ),
    }));

  // Every bet is replayed on the first half only. Table rows are already sorted by first-half edge,
  // best first. Only first-half fields are copied.
  const replayed = table.rows.map((row) => ({ row, replay: replayProfit(row.strategy, firstHalf, tableMinimum) }));
  const byEdge = replayed.slice(0, BETS_BY_EDGE);
  const byProfit = [...replayed]
    .sort((a, b) => b.replay.profit - a.replay.profit)
    .filter((entry) => !byEdge.includes(entry))
    .slice(0, BETS_BY_PROFIT);
  const bets = [...byEdge, ...byProfit].map(({ row, replay }): IdeasBet => ({
    label: row.label,
    fairHouseEdgePct: round(row.fairHouseEdge * 100, 2),
    firstHalfEdgePct: round((row.firstHalf.playerEdge ?? 0) * 100, 1),
    z: roundZ(row.firstHalf.z),
    profit: replay.profit,
    busted: replay.busted,
  }));

  // Press rows are sorted by first-half profit. Keep the best style of each base bet, so one bet
  // pressed three ways does not crowd out the others.
  const seen = new Set<string>();
  const presses: IdeasPress[] = [];
  for (const row of press?.rows ?? []) {
    if (presses.length >= MAX_PRESS_ROWS) break;
    if (seen.has(row.baseId)) continue;
    seen.add(row.baseId);
    presses.push({
      bet: row.baseLabel,
      style: PRESS_STYLE_TEXT[row.style],
      profit: row.firstHalf.profit,
      busted: row.firstHalf.busted,
      flatProfit: row.flatFirstHalf.profit,
    });
  }

  const hasFaces = firstHalf.every((r) => r.faces !== undefined);
  const payload: IdeasPayload = {
    rolls: firstHalf.length,
    tableMinimum,
    replayBankroll: REPLAY_BANKROLL,
    hasFaces,
    seven: {
      rate: round((report.seven.observed ?? 0) * 100, 1),
      fairRate: round(report.seven.fair * 100, 1),
      z: roundZ(report.seven.z),
    },
    patterns,
    bets,
    presses,
  };

  if (hasFaces) {
    const influence = diceInfluence(
      firstHalf.map((r) => {
        const [leftDie, rightDie] = r.faces as readonly [Face, Face];
        return { leftDie, rightDie };
      }),
    );
    if (influence.status === 'ok' && influence.label !== 'random') {
      payload.dice = { p: round(influence.p, 3), label: influence.label };
    }
  }
  return payload;
}

type Obj = Record<string, unknown>;
const isObject = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const isProfit = (v: unknown): v is number => Number.isInteger(v) && isNum(v, -MAX_ABS_PROFIT, MAX_ABS_PROFIT);
const isZ = (v: unknown): v is number | null => v === null || isNum(v, -MAX_ABS_Z, MAX_ABS_Z);
const isLabel = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= MAX_LABEL && /^[\w '(),+/-]+$/.test(v);

/**
 * Checks a client-sent payload and rebuilds it from known fields only, as parseCoachPayload does
 * for the recap. Returns null when anything is out of shape or range.
 */
export function parseIdeasPayload(input: unknown): IdeasPayload | null {
  if (!isObject(input)) return null;
  const { rolls, tableMinimum, hasFaces, seven } = input;
  if (!Number.isInteger(rolls) || !isNum(rolls, 1, MAX_ROLLS)) return null;
  if (!Number.isInteger(tableMinimum) || !isNum(tableMinimum, 1, 100_000)) return null;
  if (typeof hasFaces !== 'boolean') return null;
  if (input.replayBankroll !== REPLAY_BANKROLL) return null;
  if (!isObject(seven) || !isNum(seven.rate, 0, 100) || !isNum(seven.fairRate, 0, 100) || !isZ(seven.z)) return null;

  if (!Array.isArray(input.patterns) || input.patterns.length > MAX_PATTERNS) return null;
  const patterns: IdeasPattern[] = [];
  for (const p of input.patterns) {
    if (!isObject(p) || !isLabel(p.label) || !isZ(p.z)) return null;
    if (!isNum(p.perStretch, 0, 1000) || !isNum(p.fairPerStretch, 0, 1000)) return null;
    if (!isNum(p.sharePct, 0, 100) || !isNum(p.fairSharePct, 0, 100)) return null;
    patterns.push({
      label: p.label,
      perStretch: p.perStretch,
      fairPerStretch: p.fairPerStretch,
      sharePct: p.sharePct,
      fairSharePct: p.fairSharePct,
      z: p.z,
    });
  }

  if (!Array.isArray(input.bets) || input.bets.length > MAX_BETS) return null;
  const bets: IdeasBet[] = [];
  for (const b of input.bets) {
    if (!isObject(b) || !isLabel(b.label) || !isZ(b.z)) return null;
    if (!isNum(b.fairHouseEdgePct, -100, 100) || !isNum(b.firstHalfEdgePct, -100_000, 100_000)) return null;
    if (!isProfit(b.profit)) return null;
    if (typeof b.busted !== 'boolean') return null;
    bets.push({
      label: b.label,
      fairHouseEdgePct: b.fairHouseEdgePct,
      firstHalfEdgePct: b.firstHalfEdgePct,
      z: b.z,
      profit: b.profit,
      busted: b.busted,
    });
  }

  if (!Array.isArray(input.presses) || input.presses.length > MAX_PRESS_ROWS) return null;
  const presses: IdeasPress[] = [];
  for (const p of input.presses) {
    if (!isObject(p) || !isLabel(p.bet) || typeof p.style !== 'string' || !PRESS_STYLE_TEXTS.includes(p.style)) {
      return null;
    }
    if (!isProfit(p.profit) || !isProfit(p.flatProfit) || typeof p.busted !== 'boolean') return null;
    presses.push({
      bet: p.bet,
      style: p.style as PressStyleText,
      profit: p.profit,
      busted: p.busted,
      flatProfit: p.flatProfit,
    });
  }

  const payload: IdeasPayload = {
    rolls,
    tableMinimum,
    replayBankroll: REPLAY_BANKROLL,
    hasFaces,
    seven: { rate: seven.rate, fairRate: seven.fairRate, z: seven.z },
    patterns,
    bets,
    presses,
  };
  if (input.dice !== undefined) {
    const dice = input.dice;
    if (!isObject(dice) || !isNum(dice.p, 0, 1) || (dice.label !== 'influence' && dice.label !== 'possible'))
      return null;
    payload.dice = { p: dice.p, label: dice.label };
  }
  return payload;
}
