import { useCallback, useRef } from 'react';

/** Two taps on the same key this close together count as a double tap. */
export const DOUBLE_TAP_WINDOW_MS = 300;

/**
 * Returns a tap handler for a list of keys. The first tap on a key calls `onSingle`. A second
 * tap on the same key within `windowMs` calls `onDouble` instead, and a third tap starts over.
 * Single taps act at once, so there is no delay waiting to rule out a double tap.
 */
export function useDoubleTap<K>(
  onSingle: (key: K) => void,
  onDouble: (key: K) => void,
  windowMs: number = DOUBLE_TAP_WINDOW_MS,
): (key: K) => void {
  const last = useRef<{ key: K; time: number } | null>(null);

  return useCallback(
    (key: K) => {
      const now = Date.now();
      const previous = last.current;
      if (previous && previous.key === key && now - previous.time <= windowMs) {
        last.current = null;
        onDouble(key);
        return;
      }
      last.current = { key, time: now };
      onSingle(key);
    },
    [onSingle, onDouble, windowMs],
  );
}
