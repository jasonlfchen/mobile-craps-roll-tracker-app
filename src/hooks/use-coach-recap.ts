import { useCallback, useEffect, useRef, useState } from 'react';

import type { CoachPayload } from '@/domain/coach/prompt';
import { parseRecapResponse, RECAP_PATH } from '@/domain/coach/recap-client';

export type RecapState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; narration: string }
  | { status: 'error'; message: string };

const CONNECTION_MESSAGE = "Couldn't reach the recap service. Check your connection.";

/**
 * Requests a recap from the API route. Only one request runs at a time: starting another, or
 * calling `reset`, aborts the one in flight so a stale answer cannot overwrite a newer state.
 */
export function useCoachRecap() {
  const [state, setState] = useState<RecapState>({ status: 'idle' });
  const inFlight = useRef<AbortController | null>(null);

  useEffect(() => () => inFlight.current?.abort(), []);

  const request = useCallback(async (payload: CoachPayload) => {
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    setState({ status: 'loading' });

    try {
      const response = await fetch(RECAP_PATH, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const body: unknown = await response.json().catch(() => null);
      if (controller.signal.aborted) return;

      const result = parseRecapResponse(response.status, body);
      setState(
        result.ok ? { status: 'ready', narration: result.narration } : { status: 'error', message: result.message },
      );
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
