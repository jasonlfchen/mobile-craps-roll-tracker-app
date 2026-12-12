import { useSQLiteContext } from 'expo-sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';
import { useCallback, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react';

import { getDbRevision, subscribeDbChanges } from '@/db/change-events';

export type DbQueryState<T> = {
  data: T | undefined;
  error: Error | null;
  loading: boolean;
  reload: () => void;
};

/**
 * Runs a read against the app database. Re-runs when `deps` change or when `reload` is called.
 * Responses from superseded requests are ignored so fast navigation cannot show stale data.
 */
export function useDbQuery<T>(
  query: (db: SQLiteDatabase) => Promise<T>,
  deps: readonly unknown[],
): DbQueryState<T> {
  const db = useSQLiteContext();
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  // Bumps after any write (see notifyDbChanged), so every query on screen refreshes.
  const revision = useSyncExternalStore(subscribeDbChanges, getDbRevision);
  const requestId = useRef(0);

  // Effect events always see the latest `query` without it being a dependency.
  const run = useEffectEvent((conn: SQLiteDatabase) => query(conn));

  useEffect(() => {
    const id = ++requestId.current;
    // Must flip synchronously so consumers never render fresh deps with the previous loading state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    run(db)
      .then((result) => {
        if (id !== requestId.current) return;
        setData(result);
        setError(null);
      })
      .catch((err: unknown) => {
        if (id !== requestId.current) return;
        setError(err instanceof Error ? err : new Error(String(err)));
      })
      .finally(() => {
        if (id === requestId.current) setLoading(false);
      });
    // `deps` is supplied by callers, who own the dependency list for this generic hook.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, version, revision, ...deps]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  return { data, error, loading, reload };
}
