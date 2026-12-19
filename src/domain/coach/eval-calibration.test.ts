import {
  blankScoresCsv,
  buildSheet,
  compare,
  missesTarget,
  parseHumanScores,
  pickSample,
  type SavedRun,
} from './eval-calibration';
import type { JudgeScores } from './eval-scoring';

const score = (v: number): JudgeScores => ({ accuracy: v, honesty: v, usefulness: v, clarity: v, framing: v });

/** Builds a map of id to scores from a list of per-recap accuracy values, all other dimensions equal. */
const mapOf = (values: number[]): Map<string, JudgeScores> =>
  new Map(values.map((v, i) => [`c${String(i + 1).padStart(2, '0')}`, score(v)]));

describe('pickSample', () => {
  const runs = (fixture: string, count: number, judged = true): SavedRun[] =>
    Array.from({ length: count }, (_, index) => ({
      fixture,
      index,
      narration: `${fixture} ${index}`,
      judge: judged ? { scores: score(4) } : null,
    }));

  test('takes the quota from each fixture and gives ids c01 onward', () => {
    const pool = [...runs('a', 10), ...runs('b', 10)];
    const sample = pickSample(pool, { a: 3, b: 2 }, 5);
    expect(sample).toHaveLength(5);
    expect(sample.filter((s) => s.fixture === 'a')).toHaveLength(3);
    expect(sample.filter((s) => s.fixture === 'b')).toHaveLength(2);
    expect(sample.map((s) => s.id)).toEqual(['c01', 'c02', 'c03', 'c04', 'c05']);
  });

  test('never picks a run that failed a gate', () => {
    const pool = [...runs('a', 2), ...runs('a', 4, false).map((r, i) => ({ ...r, index: 10 + i }))];
    const sample = pickSample(pool, { a: 2 }, 3);
    expect(sample.every((s) => s.index < 10)).toBe(true);
  });

  test('is repeatable for the same seed', () => {
    const pool = [...runs('a', 10), ...runs('b', 10)];
    expect(pickSample(pool, { a: 4, b: 4 }, 9)).toEqual(pickSample(pool, { a: 4, b: 4 }, 9));
  });

  test('fails loudly when a fixture has too few judged runs', () => {
    expect(() => pickSample(runs('a', 2), { a: 3 }, 1)).toThrow(/need 3 judged runs for "a", found 2/);
  });
});

describe('buildSheet', () => {
  const items = [
    {
      id: 'c01',
      fixture: 'all-sevens',
      index: 0,
      narration: 'Seven came up 36 times.',
      judgeScores: score(5),
    },
  ];

  test('shows the findings, the recap and the anchors for each item', () => {
    const sheet = buildSheet(items, { 'all-sevens': '{"status":"ok"}' });
    expect(sheet).toContain('### c01');
    expect(sheet).toContain('{"status":"ok"}');
    expect(sheet).toContain('> Seven came up 36 times.');
    expect(sheet).toContain('5: every claim matches the findings');
  });

  test('never shows the judge, its scores or the fixture name', () => {
    const sheet = buildSheet(items, { 'all-sevens': '{}' });
    expect(sheet).not.toMatch(/judge/i);
    expect(sheet).not.toContain('all-sevens');
  });

  test('refuses an item whose fixture has no findings', () => {
    expect(() => buildSheet(items, {})).toThrow(/no findings for fixture "all-sevens"/);
  });
});

describe('parseHumanScores', () => {
  const ids = ['c01', 'c02'];
  const header = 'id,accuracy,honesty,usefulness,clarity,framing';

  test('reads a filled file', () => {
    const scores = parseHumanScores(`${header}\nc01,5,4,4,3,5\nc02,1,2,3,4,5\n`, ids);
    expect(scores.get('c01')).toEqual({ accuracy: 5, honesty: 4, usefulness: 4, clarity: 3, framing: 5 });
    expect(scores.get('c02')!.accuracy).toBe(1);
  });

  test('rejects the wrong header', () => {
    expect(() => parseHumanScores(`id,accuracy\nc01,5,4,4,3,5\n`, ids)).toThrow(/header must be/);
  });

  test('rejects a blank cell, a score outside 1 to 5, and a fraction', () => {
    expect(() => parseHumanScores(`${header}\nc01,,4,4,3,5\nc02,5,4,4,3,5\n`, ids)).toThrow(/c01 accuracy/);
    expect(() => parseHumanScores(`${header}\nc01,6,4,4,3,5\nc02,5,4,4,3,5\n`, ids)).toThrow(/c01 accuracy/);
    expect(() => parseHumanScores(`${header}\nc01,3.5,4,4,3,5\nc02,5,4,4,3,5\n`, ids)).toThrow(/c01 accuracy/);
  });

  test('rejects an unknown id, a duplicate id, and a missing id', () => {
    expect(() => parseHumanScores(`${header}\nc09,5,4,4,3,5\nc02,5,4,4,3,5\n`, ids)).toThrow(/unknown id c09/);
    expect(() => parseHumanScores(`${header}\nc01,5,4,4,3,5\nc01,5,4,4,3,5\n`, ids)).toThrow(/duplicate id c01/);
    expect(() => parseHumanScores(`${header}\nc01,5,4,4,3,5\n`, ids)).toThrow(/missing scores for c02/);
  });

  test('the blank template lists every id and nothing else', () => {
    expect(blankScoresCsv(['c01', 'c02'])).toBe(`${header}\nc01,,,,,\nc02,,,,,\n`);
  });
});

describe('compare', () => {
  test('identical scores give perfect agreement and a kappa of 1', () => {
    const scores = mapOf([1, 2, 3, 4, 5, 4, 3]);
    const result = compare(scores, scores);
    expect(result.dimensions.accuracy.exact).toBe(1);
    expect(result.dimensions.accuracy.kappa).toBeCloseTo(1, 12);
    expect(result.dimensions.accuracy.quadraticKappa).toBeCloseTo(1, 12);
    expect(result.dimensions.accuracy.meanDiff).toBe(0);
    expect(result.overall.spearman).toBeCloseTo(1, 12);
  });

  test('a hand-computed 2x2 table gives kappa 0.5 on both measures', () => {
    // Human 1,1,2,2 against judge 1,2,2,2: observed agreement 0.75, chance agreement 0.5.
    const human = mapOf([1, 1, 2, 2]);
    const judge = mapOf([1, 2, 2, 2]);
    const result = compare(human, judge);
    expect(result.dimensions.accuracy.kappa).toBeCloseTo(0.5, 12);
    expect(result.dimensions.accuracy.quadraticKappa).toBeCloseTo(0.5, 12);
    expect(result.dimensions.accuracy.exact).toBe(0.75);
    expect(result.dimensions.accuracy.meanDiff).toBe(0.25);
  });

  test('a judge that is always one point higher is within one but not exact', () => {
    const human = mapOf([1, 2, 3, 4]);
    const judge = mapOf([2, 3, 4, 5]);
    const result = compare(human, judge);
    expect(result.dimensions.accuracy.exact).toBe(0);
    expect(result.dimensions.accuracy.withinOne).toBe(1);
    expect(result.dimensions.accuracy.meanDiff).toBe(1);
  });

  test('constant scores on both sides do not divide by zero', () => {
    const constant = mapOf([5, 5, 5]);
    const result = compare(constant, constant);
    expect(result.dimensions.accuracy.kappa).toBe(1);
    expect(result.dimensions.accuracy.quadraticKappa).toBe(1);
    expect(result.overall.spearman).toBeNull();
  });

  test('misses the target when a dimension is below 0.6, and reports it', () => {
    const human = mapOf([1, 2, 3, 4, 5]);
    const judge = mapOf([5, 4, 3, 2, 1]);
    const result = compare(human, judge);
    expect(missesTarget(result).length).toBeGreaterThan(0);
    expect(missesTarget(compare(human, human))).toEqual([]);
  });
});
