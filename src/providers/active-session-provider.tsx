import { createContext, use, useCallback, useMemo, useState, type PropsWithChildren } from 'react';

import { listSessions, type SessionSummary } from '@/db/sessions-repo';
import { useDbQuery } from '@/hooks/use-db-query';

type ActiveSessionValue = {
  sessions: SessionSummary[] | undefined;
  sessionsLoading: boolean;
  sessionsError: Error | null;
  reloadSessions: () => void;
  /** The explicitly selected session, or the most recently used one when none is selected. */
  activeSessionId: number | null;
  selectSession: (id: number) => void;
};

const ActiveSessionContext = createContext<ActiveSessionValue | null>(null);

export function ActiveSessionProvider({ children }: PropsWithChildren) {
  const list = useDbQuery<SessionSummary[]>((db) => listSessions(db), []);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const selectSession = useCallback((id: number) => setSelectedId(id), []);

  const value = useMemo<ActiveSessionValue>(() => {
    const sessions = list.data;
    const stillExists = sessions?.some((s) => s.id === selectedId) ?? false;
    const activeSessionId = stillExists ? selectedId : (sessions?.[0]?.id ?? null);
    return {
      sessions,
      sessionsLoading: list.loading,
      sessionsError: list.error,
      reloadSessions: list.reload,
      activeSessionId,
      selectSession,
    };
  }, [list.data, list.loading, list.error, list.reload, selectedId, selectSession]);

  return <ActiveSessionContext value={value}>{children}</ActiveSessionContext>;
}

export function useActiveSession(): ActiveSessionValue {
  const value = use(ActiveSessionContext);
  if (!value) throw new Error('useActiveSession must be used inside ActiveSessionProvider');
  return value;
}
