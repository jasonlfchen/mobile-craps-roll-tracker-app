import { MIN_ROLLS, Z_THRESHOLD } from '../coach/findings';
import { tableMinimumViolation } from './minimums';
import { BUY_TRUE_ODDS, PLACE_PROFIT, PLACE_UNIT, placeAmount, type PointNumber } from './edge';
import { HARDWAY_PRESS_UNIT, pressStep } from './press';
import type { Face } from '../dice';
import { mulberry32, rollDice } from './random';
import { DEFAULT_PAYOUTS, type PayoutConfig } from './payouts';
import { SEVEN, STANDARD_RULES, type TableRules } from './rules';
import { COME_OUT, stepTable, type TableState } from './table-state';
import { hopCombos, matchesPair } from './hops';
import type {
  AnySevenBet,
  FieldBet,
  HardwayBet,
  HardwayPoint,
  HopBet,
  HopPairBet,
  LineBet,
  OddsSetting,
  PlaceBet,
  Strategy,
  Timing,
} from './strategy';

/**
 * One roll for the simulator. Faces are needed by bets that depend on the exact dice (hops on a pair);
 * `double` is enough for bets that only need to know whether the dice matched (hardways, hops by total).
 * Faces imply `double`.
 */
export type SimRoll = { total: number; faces?: readonly [Face, Face]; double?: boolean };

/** The simulator takes plain totals or roll objects. Plain totals carry no face information. */
export type SimInput = readonly (number | SimRoll)[];

function toSimRoll(roll: number | SimRoll): SimRoll {
  return typeof roll === 'number' ? { total: roll } : roll;
}

/** Whether a bet with this timing works on a roll thrown from `state`. */
export function isWorking(when: Timing | undefined, state: TableState): boolean {
  if (when === undefined || when === 'always') return true;
  return when === 'pointOn' ? state.phase === 'point' : state.phase === 'come-out';
}

export type SimOptions = {
  /** Stop betting once the net falls to minus this amount. Infinity means never. */
  bankroll?: number;
  payouts?: PayoutConfig;
  /** Table minimum for Place bets set to 'minimum'. Defaults to the payout config. */
  tableMinimum?: number;
  rules?: TableRules;
};

/** Stake for a Place bet: an explicit amount, or the exact-payout stake at the table minimum. */
function placeStake(bet: PlaceBet, tableMinimum: number): number {
  return bet.amount === 'minimum' ? placeAmount(bet.point, tableMinimum) : bet.amount;
}

/** Where a Place bet sits after its regression, or null when it never regresses. */
function regressStake(bet: PlaceBet, tableMinimum: number): number | null {
  if (bet.regressTo === undefined) return null;
  return bet.regressTo === 'minimum' ? placeAmount(bet.point, tableMinimum) : bet.regressTo;
}

/**
 * Place win, or Buy win for 4 and 10 at or above the auto-buy threshold: 2:1 less the 5% commission,
 * which is charged on the bet and rounded down. Below the threshold it is the Place payout.
 */
function placeWinnings(point: PointNumber, amount: number, payouts: PayoutConfig): number {
  const autoBuys = payouts.autoBuyPoints.includes(point) && amount >= payouts.autoBuyMinimum;
  if (!autoBuys) return winnings(amount, PLACE_PROFIT[point]);
  return winnings(amount, BUY_TRUE_ODDS[point]) - Math.floor(payouts.commissionRate * amount);
}

export type SimulationResult = {
  rollsPlayed: number;
  /** Money won (positive) or lost (negative) over the session. */
  net: number;
  /** Stakes on resolved bets: each roll a Place bet or line bet settles counts its stake. Open bets at the end are left out. */
  wagered: number;
  maxDrawdown: number;
  busted: boolean;
  /** Net change on each roll, for statistics. */
  perRoll: number[];
};

/** Hard 4 and hard 10 pay the same; so do hard 6 and hard 8. */
function hardwayPayout(point: HardwayPoint, payouts: PayoutConfig): number {
  return point === 4 || point === 10 ? payouts.hardFour : payouts.hardSix;
}

/** Field outcomes that lose: 5, 6, 7 and 8. */
const FIELD_LOSES = new Set([5, 6, 7, 8]);

/** Stake placed behind a line bet, in dollars. Capped at the table maximum for the point. */
function oddsStake(setting: OddsSetting, point: number, amount: number, payouts: PayoutConfig): number {
  if (setting === 'none') return 0;
  const max = payouts.maxOdds[point as PointNumber];
  const multiple = setting === 'max' ? max : Math.min(setting, max);
  return multiple * amount;
}

/**
 * Winnings on a stake at a payout ratio, rounded down to whole dollars as casinos pay in chips.
 * The small epsilon stops float error (6 x 7/6) from rounding 7 down to 6.
 */
export function winnings(stake: number, ratio: number): number {
  return Math.floor(stake * ratio + 1e-9);
}

/** The line bet's stake for the next come-out: the base amount, doubled per loss for a martingale. */
function nextStake(bet: LineBet, losses: number, tableMinimum: number): number {
  const base = bet.amount === 'minimum' ? tableMinimum : bet.amount;
  return bet.progression === 'martingale' ? base * 2 ** Math.min(losses, bet.maxDoublings) : base;
}

/**
 * Plays a strategy over a sequence of roll totals, resolving every bet against the table state.
 * Exact for the rules it models: the simulator and the closed-form edges in edge.ts share the
 * payouts and table rules, so their results should agree (checked in simulate.test.ts).
 */
export function simulate(strategy: Strategy, rolls: SimInput, options: SimOptions = {}): SimulationResult {
  const payouts = options.payouts ?? DEFAULT_PAYOUTS;
  const tableMinimum = options.tableMinimum ?? payouts.tableMinimum;
  const rules = options.rules ?? STANDARD_RULES;
  const bankroll = options.bankroll ?? Infinity;
  const lineBet = strategy.bets.find((bet): bet is LineBet => bet.kind === 'line') ?? null;
  const placeBets = strategy.bets.filter((bet): bet is PlaceBet => bet.kind === 'place');
  const fieldBet = strategy.bets.find((bet): bet is FieldBet => bet.kind === 'field') ?? null;
  const violation = tableMinimumViolation(strategy.bets, tableMinimum);
  if (violation) throw new Error(violation);
  const fieldAmount = fieldBet ? (fieldBet.amount === 'minimum' ? tableMinimum : fieldBet.amount) : 0;
  const anySevenBet = strategy.bets.find((bet): bet is AnySevenBet => bet.kind === 'anySeven') ?? null;
  const hardwayBets = strategy.bets.filter((bet): bet is HardwayBet => bet.kind === 'hardway');
  const hopBets = strategy.bets.filter((bet): bet is HopBet => bet.kind === 'hop');
  const hopPairBets = strategy.bets.filter((bet): bet is HopPairBet => bet.kind === 'hopPair');
  const needsDouble = hardwayBets.length > 0 || hopBets.length > 0;

  let state: TableState = COME_OUT;
  let losses = 0;
  let line: { bet: LineBet; amount: number; odds: number; point: number | null } | null = null;
  const placed = new Map<PointNumber, number>();
  /** Wins on each pressed Place bet since its last press cycle started. */
  const pressHits = new Map<PointNumber, number>();
  /** Wins on the group of 'group' press bets since the last collect. The group shares one count. */
  let groupHits = 0;
  /** Place bets that have taken their regression since they went up. A 7 clears this. */
  const regressed = new Set<PointNumber>();
  /** Each hardway's current bet and wins since its last collect, while it is pressed up. */
  const hardStake = new Map<HardwayPoint, { amount: number; hits: number }>();
  let net = 0;
  let peak = 0;
  let maxDrawdown = 0;
  let wagered = 0;
  let busted = false;
  const perRoll: number[] = [];

  for (const input of rolls) {
    if (net <= -bankroll) {
      busted = true;
      break;
    }
    const roll = toSimRoll(input);
    const { total } = roll;
    const double = roll.faces ? roll.faces[0] === roll.faces[1] : roll.double;
    if (needsDouble && double === undefined) {
      throw new Error('hardway and hop bets need to know whether each roll was a double');
    }
    if (hopPairBets.length > 0 && !roll.faces) {
      throw new Error('a hop on an exact pair needs the dice faces of every roll');
    }
    const before = net;
    const { outcome, stateAfter } = stepTable(state, total, rules);

    // Place bets work on every working roll until a 7 takes them down. A win pays and the bet stays up,
    // so each roll that resolves a bet counts its stake as wagered (the basis of the house edge). A bet
    // that is not working on this roll stays on the table untouched.
    if (placeBets.length > 0) {
      const works = (point: number) => isWorking(placeBets.find((b) => b.point === point)?.when, state);
      for (const bet of placeBets) {
        if (isWorking(bet.when, state) && !placed.has(bet.point)) {
          placed.set(bet.point, placeStake(bet, tableMinimum));
        }
      }
      if (total === SEVEN) {
        let lostAny = false;
        for (const [point, amount] of placed) {
          if (!works(point)) continue;
          net -= amount;
          wagered += amount;
          placed.delete(point);
          pressHits.delete(point);
          regressed.delete(point);
          lostAny = true;
        }
        if (lostAny) groupHits = 0;
      } else {
        const point = total as PointNumber;
        const amount = placed.get(point);
        if (amount !== undefined && works(point)) {
          net += placeWinnings(point, amount, payouts);
          wagered += amount;
          // A press: the first `presses` wins grow the bet (see pressStep), and the next win collects
          // and drops it back to the base. Winnings are banked, so only the principal changes here.
          const bet = placeBets.find((b) => b.point === point);
          const regress = bet ? regressStake(bet, tableMinimum) : null;
          if (bet && regress !== null && !regressed.has(point)) {
            // Regression: the first win takes the bet down to `regressTo`; presses count from there.
            placed.set(point, regress);
            regressed.add(point);
          } else if (bet?.presses && bet.pressScope === 'group') {
            // Shared count: the first `presses` wins on the group press this number, and the next
            // win collects and regresses every group bet that is up.
            groupHits += 1;
            if (groupHits <= bet.presses) {
              placed.set(point, pressStep(amount, bet.pressStyle, PLACE_UNIT[point]));
            } else {
              for (const other of placeBets) {
                if (other.pressScope === 'group' && placed.has(other.point)) {
                  placed.set(other.point, placeStake(other, tableMinimum));
                }
              }
              groupHits = 0;
            }
          } else if (bet?.presses) {
            const hits = (pressHits.get(point) ?? 0) + 1;
            if (hits <= bet.presses) {
              placed.set(point, pressStep(amount, bet.pressStyle, PLACE_UNIT[point]));
              pressHits.set(point, hits);
            } else {
              placed.set(point, regress ?? placeStake(bet, tableMinimum));
              pressHits.set(point, 0);
            }
          }
        }
      }
    }

    if (fieldBet && isWorking(fieldBet.when, state)) {
      wagered += fieldAmount;
      if (FIELD_LOSES.has(total)) {
        net -= fieldAmount;
      } else if (total === 2) {
        net += winnings(fieldAmount, payouts.fieldTwo);
      } else if (total === 12) {
        net += winnings(fieldAmount, payouts.fieldTwelve);
      } else {
        net += fieldAmount;
      }
    }

    if (anySevenBet && isWorking(anySevenBet.when, state)) {
      wagered += anySevenBet.amount;
      net += total === SEVEN ? winnings(anySevenBet.amount, payouts.anySeven) : -anySevenBet.amount;
    }

    // A hardway is decided by a 7 or by its point; any other roll leaves it up. After a loss it is bet
    // again at the base, so the stake counts once per decision. A pressed hardway grows after a win.
    for (const bet of hardwayBets) {
      if (!isWorking(bet.when, state) || (total !== SEVEN && total !== bet.point)) continue;
      const base = bet.amount === 'minimum' ? tableMinimum : bet.amount;
      const current = hardStake.get(bet.point) ?? { amount: base, hits: 0 };
      wagered += current.amount;
      if (total === bet.point && double) {
        net += winnings(current.amount, hardwayPayout(bet.point, payouts));
        if (bet.presses) {
          const hits = current.hits + 1;
          hardStake.set(
            bet.point,
            hits <= bet.presses
              ? { amount: pressStep(current.amount, bet.pressStyle, HARDWAY_PRESS_UNIT), hits }
              : { amount: base, hits: 0 },
          );
        }
      } else {
        net -= current.amount;
        hardStake.delete(bet.point);
      }
    }

    // A hop by total is one bet per covered pair. The winning pair pays; the others lose.
    for (const bet of hopBets) {
      if (!isWorking(bet.when, state)) continue;
      const combos = hopCombos(bet.total, bet.way).length;
      wagered += bet.amount * combos;
      const hit = total === bet.total && double === (bet.way === 'hard');
      const payout = bet.way === 'hard' ? payouts.hopHard : payouts.hopEasy;
      net += hit ? winnings(bet.amount, payout) - bet.amount * (combos - 1) : -bet.amount * combos;
    }

    for (const bet of hopPairBets) {
      if (!isWorking(bet.when, state) || !roll.faces) continue;
      wagered += bet.amount;
      const payout = bet.faces[0] === bet.faces[1] ? payouts.hopHard : payouts.hopEasy;
      net += matchesPair(roll.faces, bet.faces) ? winnings(bet.amount, payout) : -bet.amount;
    }

    if (lineBet) {
      if (line == null && state.phase === 'come-out') {
        const amount = nextStake(lineBet, losses, tableMinimum);
        line = { bet: lineBet, amount, odds: 0, point: null };
        wagered += amount;
      }
      if (line) {
        const { amount, odds } = line;
        let lineNet = 0;
        let settled = false;
        if (line.point == null) {
          // The come-out roll for this line bet.
          if (outcome === 'point-set') {
            line.point = total;
            line.odds = oddsStake(lineBet.odds, total, amount, payouts);
            wagered += line.odds;
          } else {
            settled = true;
            if (lineBet.line === 'pass') {
              lineNet = outcome === 'natural' ? amount : -amount;
            } else if (outcome === 'natural') {
              lineNet = -amount;
            } else {
              // Don't Pass: a come-out craps wins, except the pushes (12 under standard rules).
              lineNet = rules.comeOutPushes.includes(total) ? 0 : amount;
            }
          }
        } else if (outcome === 'point-made' || outcome === 'seven-out') {
          settled = true;
          const ratio = BUY_TRUE_ODDS[line.point as PointNumber];
          if (lineBet.line === 'pass') {
            lineNet = outcome === 'point-made' ? amount + winnings(odds, ratio) : -(amount + odds);
          } else {
            lineNet = outcome === 'point-made' ? -(amount + odds) : amount + winnings(odds, 1 / ratio);
          }
        }
        if (settled) {
          net += lineNet;
          if (lineNet > 0) losses = 0;
          else if (lineNet < 0) losses = Math.min(losses + 1, lineBet.maxDoublings);
          line = null;
        }
      }
    }

    state = stateAfter;
    perRoll.push(net - before);
    peak = Math.max(peak, net);
    maxDrawdown = Math.max(maxDrawdown, peak - net);
  }

  // A line bet still open at the end is neither won nor lost, so take its stake out of the total too.
  const open = line ? line.amount + line.odds : 0;
  return { rollsPlayed: perRoll.length, net, wagered: wagered - open, maxDrawdown, busted, perRoll };
}

export type MonteCarloOptions = SimOptions & {
  seed: number;
  sessions: number;
  rollsPerSession: number;
};

export type MonteCarloResult = {
  sessions: number;
  rollsPerSession: number;
  meanNet: number;
  sdNet: number;
  /** House edge measured on all settled stakes: -net / wagered. Compare with the closed-form edge. */
  houseEdge: number;
  /** Share of sessions that hit the bankroll limit. */
  riskOfRuin: number;
};

/** Plays many seeded sessions of the same length and reports the spread of outcomes. */
export function monteCarlo(strategy: Strategy, options: MonteCarloOptions): MonteCarloResult {
  const rng = mulberry32(options.seed);
  let sumNet = 0;
  let sumSquares = 0;
  let totalWagered = 0;
  let totalNet = 0;
  let busted = 0;
  for (let i = 0; i < options.sessions; i++) {
    const rolls = rollDice(rng, options.rollsPerSession).map((faces): SimRoll => ({
      total: faces[0] + faces[1],
      faces,
      double: faces[0] === faces[1],
    }));
    const result = simulate(strategy, rolls, options);
    sumNet += result.net;
    sumSquares += result.net * result.net;
    totalNet += result.net;
    totalWagered += result.wagered;
    if (result.busted) busted++;
  }
  const n = options.sessions;
  const mean = sumNet / n;
  const variance = n > 1 ? (sumSquares - n * mean * mean) / (n - 1) : 0;
  return {
    sessions: n,
    rollsPerSession: options.rollsPerSession,
    meanNet: mean,
    sdNet: Math.sqrt(Math.max(variance, 0)),
    houseEdge: totalWagered > 0 ? -totalNet / totalWagered : 0,
    riskOfRuin: busted / n,
  };
}

export type WalkForwardSegment = {
  rolls: number;
  net: number;
  wagered: number;
  /** Mean net per roll divided by its standard error. Null when there is too little variation to compute it. */
  z: number | null;
};

export type WalkForwardResult = {
  inSample: WalkForwardSegment;
  outOfSample: WalkForwardSegment;
  /**
   * Judged on the out-of-sample half only. "positive" or "negative" needs |z| at or above the
   * findings threshold and at least MIN_ROLLS rolls. Everything else is "no-evidence".
   */
  verdict: 'insufficient-rolls' | 'no-evidence' | 'positive' | 'negative';
  /** The first half looked significantly positive but the second half did not. */
  overfitWarning: boolean;
};

function segment(result: SimulationResult): WalkForwardSegment {
  const n = result.perRoll.length;
  let z: number | null = null;
  if (n >= 2) {
    const mean = result.perRoll.reduce((sum, x) => sum + x, 0) / n;
    const variance = result.perRoll.reduce((sum, x) => sum + (x - mean) ** 2, 0) / (n - 1);
    if (variance > 0) z = mean / Math.sqrt(variance / n);
  }
  return { rolls: n, net: result.net, wagered: result.wagered, z };
}

/**
 * Splits one session in two: the first part is the "in-sample" run and the second part is held
 * out. Use it to test whether an apparent result in the first half survives in the second.
 */
export function walkForward(
  strategy: Strategy,
  rolls: SimInput,
  options: SimOptions & { splitAt?: number } = {},
): WalkForwardResult {
  const splitAt = options.splitAt ?? Math.floor(rolls.length / 2);
  const inSample = segment(simulate(strategy, rolls.slice(0, splitAt), options));
  const outOfSample = segment(simulate(strategy, rolls.slice(splitAt), options));

  let verdict: WalkForwardResult['verdict'] = 'no-evidence';
  if (outOfSample.rolls < MIN_ROLLS) verdict = 'insufficient-rolls';
  else if (outOfSample.z != null && outOfSample.z >= Z_THRESHOLD) verdict = 'positive';
  else if (outOfSample.z != null && outOfSample.z <= -Z_THRESHOLD) verdict = 'negative';

  const inSampleLooked = inSample.z != null && inSample.z >= Z_THRESHOLD;
  return { inSample, outOfSample, verdict, overfitWarning: inSampleLooked && verdict !== 'positive' };
}
