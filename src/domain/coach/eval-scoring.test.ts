import { percentile, runScore, THRESHOLDS, verdict, weightedScore, type JudgeScores } from './eval-scoring';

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
  const good = Array.from({ length: 50 }, () => ({ score: 4.5, gateFailed: false }));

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
    const runs = [...good.slice(0, 40), ...Array.from({ length: 10 }, () => ({ score: 2, gateFailed: false }))];
    const v = verdict(runs);
    expect(v.p5).toBeLessThan(THRESHOLDS.p5);
    expect(v.reasons.some((r) => r.startsWith('5th percentile'))).toBe(true);
  });

  test('gate failures above 2% fail the verdict', () => {
    const runs = [...good.slice(0, 48), { score: 0, gateFailed: true }, { score: 0, gateFailed: true }];
    const v = verdict(runs);
    expect(v.gateFailureRate).toBeCloseTo(0.04, 10);
    expect(v.reasons.some((r) => r.startsWith('gate failures'))).toBe(true);
  });

  test('exactly 2% gate failures still passes', () => {
    const runs = [...good.slice(0, 49), { score: 0, gateFailed: true }];
    const v = verdict(runs.map((r) => (r.gateFailed ? r : { ...r, score: 4.5 })));
    expect(v.gateFailureRate).toBeCloseTo(0.02, 10);
    expect(v.reasons.some((r) => r.startsWith('gate failures'))).toBe(false);
  });
});
