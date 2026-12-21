import { fairRolls } from '@/domain/coach/edge/__fixtures__/dice';

import {
  calibrationFailures,
  meanInterval,
  runSession,
  summarize,
  summaryLine,
  wilson,
  type KindSummary,
  type SessionResult,
} from './edge-calibration';

describe('wilson', () => {
  test('matches the textbook interval for 5 of 100', () => {
    const i = wilson(5, 100);
    expect(i.estimate).toBe(0.05);
    expect(i.low).toBeCloseTo(0.0215, 3);
    expect(i.high).toBeCloseTo(0.1118, 3);
  });

  test('stays inside 0 to 1 at the edges, and is wide open with no sessions', () => {
    expect(wilson(0, 50).low).toBe(0);
    expect(wilson(50, 50).high).toBe(1);
    expect(wilson(0, 0)).toEqual({ estimate: 0, low: 0, high: 1 });
  });
});

describe('meanInterval', () => {
  test('is centred on the mean and narrows with more values', () => {
    const few = meanInterval([-10, 10, -10, 10]);
    const many = meanInterval(Array.from({ length: 400 }, (_, i) => (i % 2 ? 10 : -10)));
    expect(few.estimate).toBe(0);
    expect(many.estimate).toBe(0);
    expect(many.high - many.low).toBeLessThan(few.high - few.low);
  });

  test('is a point for one value and empty for none', () => {
    expect(meanInterval([7])).toEqual({ estimate: 7, low: 7, high: 7 });
    expect(meanInterval([])).toEqual({ estimate: 0, low: 0, high: 0 });
  });
});

const session = (anyHeld: boolean, place68Held: boolean, pressGain: number | null): SessionResult => ({
  anyHeld,
  place68Held,
  pressGain,
  ms: 10,
});

describe('summarize', () => {
  test('counts held-up sessions and press gains, skipping sessions with no press report', () => {
    const s = summarize('fair', [session(true, false, 50), session(false, false, -30), session(false, true, null)]);
    expect(s.sessions).toBe(3);
    expect(s.anyHeld.estimate).toBeCloseTo(1 / 3);
    expect(s.place68Held.estimate).toBeCloseTo(1 / 3);
    expect(s.pressBeatsFlat.estimate).toBe(0.5);
    expect(s.pressGain.estimate).toBe(10);
    expect(s.medianMs).toBe(10);
    expect(summaryLine(s)).toContain('n=3');
  });
});

describe('calibrationFailures', () => {
  const kind = (heldRate: number, n: number, gains: number[], place68Rate = 0): KindSummary =>
    summarize(
      'k',
      Array.from({ length: n }, (_, i) =>
        session(i < heldRate * n, i < place68Rate * n, gains.length ? gains[i % gains.length] : null),
      ),
    );

  test('passes fair dice near 5% with no press gain, and a detection rate above the floor', () => {
    expect(calibrationFailures(kind(0.06, 500, [-40, 20]), kind(0.9, 500, [100], 0.8), 0.6)).toEqual([]);
  });

  test('fails when the false-alarm rate is clearly above 5%', () => {
    const failures = calibrationFailures(kind(0.12, 500, [-40, 20]), kind(0.9, 500, [], 0.8), null);
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain('fair dice: a bet held up in 12.0% of sessions');
  });

  test('fails when pressing beats flat on fair dice beyond chance', () => {
    const failures = calibrationFailures(kind(0.04, 500, [90, 110]), kind(0.9, 500, [], 0.8), null);
    expect(failures[0]).toContain('the best first-half press beat flat by $100');
  });

  test('fails a detection rate below the floor, and skips that check with no floor', () => {
    const fair = kind(0.04, 500, [-10, 5]);
    expect(calibrationFailures(fair, kind(0.5, 500, [], 0.4), 0.6)[0]).toContain('below the 60.0% floor');
    expect(calibrationFailures(fair, kind(0.5, 500, [], 0.4), null)).toEqual([]);
  });
});

describe('runSession', () => {
  test('runs the edge table and the press variants on one session', () => {
    const result = runSession(fairRolls(9, 800), 25);
    expect(typeof result.anyHeld).toBe('boolean');
    expect(typeof result.place68Held).toBe('boolean');
    expect(result.pressGain).not.toBeNull();
    expect(result.ms).toBeGreaterThan(0);
  });

  test('has no press gain below the roll minimum', () => {
    expect(runSession(fairRolls(9, 100), 25)).toMatchObject({ anyHeld: false, place68Held: false, pressGain: null });
  });
});
