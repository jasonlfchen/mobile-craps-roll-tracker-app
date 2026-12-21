import {
  isWrongClaim,
  percentile,
  runScore,
  THRESHOLDS,
  verdict,
  weightedScore,
  type JudgeScores,
} from './eval-scoring';

const all = (n: number): JudgeScores => ({ accuracy: n, honesty: n, usefulness: n, clarity: n, framing: n });

describe('weightedScore', () => {
  test('all fives score 5 and all ones score 1', () => {
    expect(weightedScore(all(5))).toBe(5);
    expect(weightedScore(all(1))).toBe(1);
  });

  test('weights follow the rubric: accuracy counts most', () => {
    const accuracyOnly: JudgeScores = { ...all(1), accuracy: 5 };
    expect(weightedScore(accuracyOnly)).toBeCloseTo(1 + 4 * 0.3, 10);
  });
});

describe('runScore', () => {
  test('a gate failure scores 0 whatever the judge said', () => {
    expect(runScore(true, all(5))).toBe(0);
  });

  test('a run that passed the gates needs judge scores', () => {
    expect(() => runScore(false, null)).toThrow();
  });

  test('a wrong claim (accuracy 2 or lower) scores 0 even when every other dimension is 5', () => {
    expect(runScore(false, { ...all(5), accuracy: 2 })).toBe(0);
    expect(runScore(false, { ...all(5), accuracy: 1 })).toBe(0);
  });

  test('accuracy 3 is one loose claim, not a wrong one, and scores as usual', () => {
    expect(isWrongClaim({ ...all(5), accuracy: 3 })).toBe(false);
    expect(runScore(false, { ...all(5), accuracy: 3 })).toBeCloseTo(weightedScore({ ...all(5), accuracy: 3 }), 10);
  });
});

describe('percentile', () => {
  test('nearest rank', () => {
    const values = Array.from({ length: 20 }, (_, i) => i + 1);
    expect(percentile(values, 5)).toBe(1);
    expect(percentile(values, 50)).toBe(10);
    expect(percentile(values, 100)).toBe(20);
  });
});

describe('verdict', () => {
  const good = Array.from({ length: 50 }, () => ({ score: 4.5, gateFailed: false, wrongClaim: false }));

  test('passes when every threshold is met', () => {
    const v = verdict(good);
    expect(v.pass).toBe(true);
    expect(v.reasons).toEqual([]);
  });

  test('fails the mean threshold and says so', () => {
    const v = verdict(good.map((r) => ({ ...r, score: 3.5 })));
    expect(v.pass).toBe(false);
    expect(v.reasons.some((r) => r.startsWith('mean'))).toBe(true);
  });

  test('a few bad runs drag the 5th percentile below its threshold', () => {
    const runs = [
      ...good.slice(0, 40),
      ...Array.from({ length: 10 }, () => ({ score: 2, gateFailed: false, wrongClaim: false })),
    ];
    const v = verdict(runs);
    expect(v.p5).toBeLessThan(THRESHOLDS.p5);
    expect(v.reasons.some((r) => r.startsWith('5th percentile'))).toBe(true);
  });

  test('gate failures above 2% fail the verdict', () => {
    const runs = [
      ...good.slice(0, 48),
      { score: 0, gateFailed: true, wrongClaim: false },
      { score: 0, gateFailed: true, wrongClaim: false },
    ];
    const v = verdict(runs);
    expect(v.failureRate).toBeCloseTo(0.04, 10);
    expect(v.reasons.some((r) => r.startsWith('failures'))).toBe(true);
  });

  test('exactly 2% failures still passes', () => {
    const runs = [...good.slice(0, 49), { score: 0, gateFailed: true, wrongClaim: false }];
    const v = verdict(runs.map((r) => (r.gateFailed ? r : { ...r, score: 4.5 })));
    expect(v.failureRate).toBeCloseTo(0.02, 10);
    expect(v.reasons.some((r) => r.startsWith('failures'))).toBe(false);
  });

  test('one wrong claim in 90 runs passes, two fail', () => {
    const ninety = Array.from({ length: 90 }, () => ({ score: 4.5, gateFailed: false, wrongClaim: false }));
    const one = ninety.map((r, i) => (i === 0 ? { ...r, score: 0, wrongClaim: true } : r));
    const two = one.map((r, i) => (i === 1 ? { ...r, score: 0, wrongClaim: true } : r));
    expect(verdict(one).pass).toBe(true);
    expect(verdict(one).wrongClaims).toBe(1);
    expect(verdict(two).pass).toBe(false);
    expect(verdict(two).reasons.join(' ')).toContain('0 gate, 2 wrong claim');
  });

  test('a run with a gate failure and a wrong claim counts once', () => {
    const runs = [...good.slice(0, 49), { score: 0, gateFailed: true, wrongClaim: true }];
    const v = verdict(runs);
    expect(v.failureRate).toBeCloseTo(0.02, 10);
    expect(v.gateFailures).toBe(1);
    expect(v.wrongClaims).toBe(0);
  });
});
