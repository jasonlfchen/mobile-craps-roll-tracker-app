import { findStrategy } from './catalog';

/** Whole-dollar limits shared by the Betting tab and the Dice Coach chat. */
export const MAX_TABLE_MINIMUM = 1_000;
export const DEFAULT_TABLE_MINIMUM = 15;
export const MAX_BANKROLL = 1_000_000;
export const DEFAULT_BANKROLL = 500;
export const DEFAULT_STRATEGY_ID = 'pass-max-odds';

/** What the player sets on the Betting tab for one session. */
export type BettingSetup = {
  tableMinimum: number;
  bankroll: number;
  strategyId: string;
};

export const DEFAULT_BETTING_SETUP: BettingSetup = {
  tableMinimum: DEFAULT_TABLE_MINIMUM,
  bankroll: DEFAULT_BANKROLL,
  strategyId: DEFAULT_STRATEGY_ID,
};

export type SetupErrors = Partial<Record<keyof BettingSetup, string>>;
export type SetupResult = { ok: true; setup: BettingSetup } | { ok: false; errors: SetupErrors };

function wholeDollars(value: unknown, max: number): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= max;
}

/**
 * Checks a setup from the form or the database. Returns the cleaned setup, or one message per
 * field that is wrong, so the screen can show each error beside its field.
 */
export function parseBettingSetup(input: unknown): SetupResult {
  const raw = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>;
  const errors: SetupErrors = {};

  if (!wholeDollars(raw.tableMinimum, MAX_TABLE_MINIMUM)) {
    errors.tableMinimum = `Table minimum must be a whole dollar amount from 1 to ${MAX_TABLE_MINIMUM}`;
  }
  if (!wholeDollars(raw.bankroll, MAX_BANKROLL)) {
    errors.bankroll = `Bankroll must be a whole dollar amount from 1 to ${MAX_BANKROLL.toLocaleString('en-US')}`;
  }
  if (typeof raw.strategyId !== 'string' || findStrategy(raw.strategyId) === undefined) {
    errors.strategyId = 'Choose one of the listed strategies';
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    setup: {
      tableMinimum: raw.tableMinimum as number,
      bankroll: raw.bankroll as number,
      strategyId: raw.strategyId as string,
    },
  };
}
