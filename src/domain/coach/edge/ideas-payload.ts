import type { Face } from '../../dice';
import { diceInfluence } from '../../dice-influence';
import type { SimRoll } from '../../bets/simulate';
import type { EdgeTable } from './edge-table';
import { REPLAY_BANKROLL } from './config';
import { betweenSevens } from './patterns';
import { parseStrategy, type StrategyBet } from '../../bets/strategy';
import { bestPerBase, PRESS_STYLE_TEXT, type PressReport } from './press-variants';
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
  /** 7s as a percent of all rolls: the only per-roll rate in the payload. */
  seven: { pctOfRolls: number; fairPctOfRolls: number; z: number | null };
  patterns: IdeasPattern[];
  bets: IdeasBet[];
  /** The best press style of each of the top pressed bets on the first half. */
  presses: IdeasPress[];
  /** The face-pair spread test on the first half. Left out when it reads as random or faces are unknown. */
  dice?: { p: number; label: 'influence' | 'possible' };
};

/**
 * A total, pair or group counted in stretches: the rolls from one 7 to the next. Field names carry
 * their units, so the model does not read a share of stretches as a share of rolls.
 */
export type IdeasPattern = {
  /** Every total in the label counts: "4 or 10" is either total, not the 4 alone. */
  label: string;
  hitsPerStretch: number;
  fairHitsPerStretch: number;
  /** Percent of stretches with at least one hit. */
  pctOfStretchesWithAny: number;
  fairPctOfStretchesWithAny: number;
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
  /** The exact bets replayed, in the strategy format, so an idea can copy them. */
  bets: StrategyBet[];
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
/** Patterns sent at most: the top ones, plus each total of a top pair such as "4 or 10" (three pairs). */
export const MAX_PATTERN_ROWS = MAX_PATTERNS + 6;
export const MAX_BETS = 12;
/** Pressed bets sent: the best style of each, for the bets with the most first-half profit. */
export const MAX_PRESS_ROWS = 6;
/** Bets in one press entry: the largest group, Across, has six. */
const MAX_PRESS_BETS = 6;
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
  const ranked = [...report.subjects]
    .filter((s) => s.shareZ !== null)
    .sort((a, b) => Math.abs(b.shareZ ?? 0) - Math.abs(a.shareZ ?? 0));
  const chosen = new Set(ranked.slice(0, MAX_PATTERNS));
  // A pair's figure counts both totals, so each total goes with it: a Place bet on one number then has
  // its own figure to quote, instead of borrowing the pair's.
  for (const pattern of [...chosen]) {
    const pair = /^pair-(\d+)-(\d+)$/.exec(pattern.id);
    for (const total of pair ? [pair[1], pair[2]] : []) {
      const single = ranked.find((s) => s.id === `total-${total}`);
      if (single) chosen.add(single);
    }
  }
  const patterns = ranked
    .filter((s) => chosen.has(s))
    .map((s): IdeasPattern => ({
      label: s.label,
      hitsPerStretch: round(s.meanPerStretch, 2),
      fairHitsPerStretch: round(s.fairMeanPerStretch, 2),
      pctOfStretchesWithAny: round(s.shareWithAny * 100, 1),
      fairPctOfStretchesWithAny: round(s.fairShareWithAny * 100, 1),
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

  const presses = bestPerBase(press?.rows ?? [], MAX_PRESS_ROWS).map((row): IdeasPress => ({
    bet: row.baseLabel,
    style: PRESS_STYLE_TEXT[row.style],
    bets: row.strategy.bets,
    profit: row.firstHalf.profit,
    busted: row.firstHalf.busted,
    flatProfit: row.flatFirstHalf.profit,
  }));

  const hasFaces = firstHalf.every((r) => r.faces !== undefined);
  const payload: IdeasPayload = {
    rolls: firstHalf.length,
    tableMinimum,
    replayBankroll: REPLAY_BANKROLL,
    hasFaces,
    seven: {
      pctOfRolls: round((report.seven.observed ?? 0) * 100, 1),
      fairPctOfRolls: round(report.seven.fair * 100, 1),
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
  if (!isObject(seven) || !isNum(seven.pctOfRolls, 0, 100) || !isNum(seven.fairPctOfRolls, 0, 100) || !isZ(seven.z)) {
    return null;
  }

  if (!Array.isArray(input.patterns) || input.patterns.length > MAX_PATTERN_ROWS) return null;
  const patterns: IdeasPattern[] = [];
  for (const p of input.patterns) {
    if (!isObject(p) || !isLabel(p.label) || !isZ(p.z)) return null;
    if (!isNum(p.hitsPerStretch, 0, 1000) || !isNum(p.fairHitsPerStretch, 0, 1000)) return null;
    if (!isNum(p.pctOfStretchesWithAny, 0, 100) || !isNum(p.fairPctOfStretchesWithAny, 0, 100)) return null;
    patterns.push({
      label: p.label,
      hitsPerStretch: p.hitsPerStretch,
      fairHitsPerStretch: p.fairHitsPerStretch,
      pctOfStretchesWithAny: p.pctOfStretchesWithAny,
      fairPctOfStretchesWithAny: p.fairPctOfStretchesWithAny,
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
    // The bets go through the strategy parser, so only valid bets at this table reach the prompt.
    const parsed = parseStrategy({ id: 'press', name: 'press', description: '', bets: p.bets }, tableMinimum);
    if (!parsed.ok || parsed.strategy.bets.length > MAX_PRESS_BETS) return null;
    presses.push({
      bet: p.bet,
      style: p.style as PressStyleText,
      bets: parsed.strategy.bets,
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
    seven: { pctOfRolls: seven.pctOfRolls, fairPctOfRolls: seven.fairPctOfRolls, z: seven.z },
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
