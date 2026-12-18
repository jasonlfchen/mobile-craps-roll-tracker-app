import { useSQLiteContext } from 'expo-sqlite';
import { useCallback } from 'react';

import { notifyDbChanged } from '@/db/change-events';
import { updateBettingSetup } from '@/db/sessions-repo';
import { type BettingSetup, type SetupResult, parseBettingSetup } from '@/domain/bets/setup';

import { useSession } from './use-session';

export type BettingSetupState = {
  /** The saved setup, or null while the session loads. */
  setup: BettingSetup | null;
  loading: boolean;
  error: Error | null;
  /**
   * Validates the input and saves it only when every field is valid. Returns the errors otherwise,
   * so the form can show them beside each field without writing anything.
   */
  save: (input: unknown) => Promise<SetupResult>;
};

/** The Betting tab's setup for the active session. Stored on the session, so each session keeps its own. */
export function useBettingSetup(sessionId: number | null): BettingSetupState {
  const db = useSQLiteContext();
  const session = useSession(sessionId);

  const save = useCallback(
    async (input: unknown): Promise<SetupResult> => {
      const result = parseBettingSetup(input);
      if (!result.ok) return result;
      if (sessionId == null) throw new Error('No active session');
      await updateBettingSetup(db, sessionId, result.setup);
      notifyDbChanged();
      return result;
    },
    [db, sessionId],
  );

  return {
    setup: session.data?.betting ?? null,
    loading: session.loading,
    error: session.error,
    save,
  };
}
