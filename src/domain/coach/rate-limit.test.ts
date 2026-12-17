import { createFixedWindowLimiter } from './rate-limit';

describe('createFixedWindowLimiter', () => {
  function clock(start = 0) {
    let time = start;
    return { now: () => time, advance: (ms: number) => (time += ms) };
  }

  test('allows up to the limit within a window, then blocks', () => {
    const limiter = createFixedWindowLimiter({ limit: 2, windowMs: 1000, now: clock().now });
    expect(limiter.allow('a')).toBe(true);
    expect(limiter.allow('a')).toBe(true);
    expect(limiter.allow('a')).toBe(false);
  });

  test('resets after the window passes', () => {
    const t = clock();
    const limiter = createFixedWindowLimiter({ limit: 1, windowMs: 1000, now: t.now });
    expect(limiter.allow('a')).toBe(true);
    expect(limiter.allow('a')).toBe(false);
    t.advance(1000);
    expect(limiter.allow('a')).toBe(true);
  });

  test('counts each key separately', () => {
    const limiter = createFixedWindowLimiter({ limit: 1, windowMs: 1000, now: clock().now });
    expect(limiter.allow('a')).toBe(true);
    expect(limiter.allow('b')).toBe(true);
    expect(limiter.allow('a')).toBe(false);
  });
});
