/** Above this many tracked keys, expired windows are dropped so the map cannot grow without limit. */
const PRUNE_THRESHOLD = 10_000;

export type RateLimiter = {
  /** True if this key is under its limit for the current window, and counts the request. */
  allow(key: string): boolean;
};

/**
 * A fixed-window counter per key. It lives in memory, so each server instance keeps its own count.
 * It slows casual abuse; it is not a hard global cap. The Anthropic spend limit is the real bound.
 */
export function createFixedWindowLimiter(options: {
  limit: number;
  windowMs: number;
  now?: () => number;
}): RateLimiter {
  const { limit, windowMs } = options;
  const now = options.now ?? Date.now;
  const windows = new Map<string, { start: number; count: number }>();

  return {
    allow(key) {
      const time = now();
      const current = windows.get(key);

      if (!current || time - current.start >= windowMs) {
        if (windows.size >= PRUNE_THRESHOLD) {
          for (const [k, w] of windows) {
            if (time - w.start >= windowMs) windows.delete(k);
          }
        }
        windows.set(key, { start: time, count: 1 });
        return true;
      }

      if (current.count >= limit) return false;
      current.count++;
      return true;
    },
  };
}
