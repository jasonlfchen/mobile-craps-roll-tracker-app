import { useCallback, useEffect, useRef, useState } from 'react';

import type { SimRoll } from '@/domain/bets/simulate';
import type { EdgeTable } from '@/domain/coach/edge/edge-table';
import { evaluateIdeas, IDEAS_PATH, parseIdeasResponse, type EvaluatedIdea } from '@/domain/coach/edge/ideas-client';
import type { IdeasPayload } from '@/domain/coach/edge/ideas-payload';

export type IdeasState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; ideas: EvaluatedIdea[]; rejectedCount: number }
  | { status: 'error'; message: string };

export type IdeasRequest = {
  /** First-half stats: the only thing sent. */
  payload: IdeasPayload;
  /** The whole log, kept on the device to test each idea on the held-out half. */
  rolls: readonly SimRoll[];
  table: Extract<EdgeTable, { status: 'ok' }>;
  tableMinimum: number;
};

const CONNECTION_MESSAGE = "Couldn't reach the ideas service. Check your connection.";

/**
 * Requests strategy ideas, then tests each one locally on both halves of the log. One request at a
 * time: starting another, or calling `reset`, aborts the one in flight.
 */
export function useStrategyIdeas() {
  const [state, setState] = useState<IdeasState>({ status: 'idle' });
  const inFlight = useRef<AbortController | null>(null);

  useEffect(() => () => inFlight.current?.abort(), []);

  const request = useCallback(async ({ payload, rolls, table, tableMinimum }: IdeasRequest) => {
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    setState({ status: 'loading' });

    try {
      const response = await fetch(IDEAS_PATH, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const body: unknown = await response.json().catch(() => null);
      if (controller.signal.aborted) return;

      const result = parseIdeasResponse(response.status, body, tableMinimum);
      if (!result.ok) {
        setState({ status: 'error', message: result.message });
        return;
      }
      const ideas = evaluateIdeas(result.ideas, rolls, table, tableMinimum);
      if (controller.signal.aborted) return;
      setState({ status: 'ready', ideas, rejectedCount: result.rejectedCount });
    } catch {
      if (controller.signal.aborted) return;
      setState({ status: 'error', message: CONNECTION_MESSAGE });
    }
  }, []);

  const reset = useCallback(() => {
    inFlight.current?.abort();
    setState({ status: 'idle' });
  }, []);

  return { state, request, reset };
}
