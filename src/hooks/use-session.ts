import { useSQLiteContext } from 'expo-sqlite';
import { useCallback } from 'react';

import { type Roll } from '@/domain/roll';
import { appendRoll, deleteLastRoll, deleteRoll, listRolls, updateRoll, type StoredRoll } from '@/db/rolls-repo';
import { notifyDbChanged } from '@/db/change-events';
import { getSession, type SessionRecord } from '@/db/sessions-repo';

import { useDbQuery } from './use-db-query';

export function useSession(sessionId: number | null) {
  return useDbQuery<SessionRecord | null>(
    (db) => (sessionId == null ? Promise.resolve(null) : getSession(db, sessionId)),
    [sessionId],
  );
}

export type SessionRolls = {
  rolls: StoredRoll[] | undefined;
  loading: boolean;
  error: Error | null;
  addRoll: (roll: Roll) => Promise<void>;
  updateRoll: (rollId: number, roll: Roll) => Promise<void>;
  deleteRoll: (rollId: number) => Promise<void>;
  undoLastRoll: () => Promise<boolean>;
};

/** Reads a session's rolls in roll order and exposes the mutations that change them. */
export function useSessionRolls(sessionId: number | null): SessionRolls {
  const db = useSQLiteContext();
  const query = useDbQuery<StoredRoll[]>(
    (conn) => (sessionId == null ? Promise.resolve([]) : listRolls(conn, sessionId)),
    [sessionId],
  );

  const addRoll = useCallback(
    async (roll: Roll) => {
      if (sessionId == null) throw new Error('No active session');
      await appendRoll(db, sessionId, roll);
      notifyDbChanged();
    },
    [db, sessionId],
  );

  const changeRoll = useCallback(
    async (rollId: number, roll: Roll) => {
      if (sessionId == null) throw new Error('No active session');
      await updateRoll(db, sessionId, rollId, roll);
      notifyDbChanged();
    },
    [db, sessionId],
  );

  const removeRoll = useCallback(
    async (rollId: number) => {
      if (sessionId == null) throw new Error('No active session');
      await deleteRoll(db, sessionId, rollId);
      notifyDbChanged();
    },
    [db, sessionId],
  );

  const undoLastRoll = useCallback(async () => {
    if (sessionId == null) return false;
    const removed = await deleteLastRoll(db, sessionId);
    notifyDbChanged();
    return removed;
  }, [db, sessionId]);

  return {
    rolls: query.data,
    loading: query.loading,
    error: query.error,
    addRoll,
    updateRoll: changeRoll,
    deleteRoll: removeRoll,
    undoLastRoll,
  };
}
