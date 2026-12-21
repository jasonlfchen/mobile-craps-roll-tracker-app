import {
  blankScoresCsv,
  buildSheet,
  compare,
  compareBinary,
  applyVerdicts,
  blankVerdictsCsv,
  buildSecondLookSheet,
  constantHumanDimensions,
  missesTarget,
  parseVerdicts,
  scoresCsv,
  selectSecondLook,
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

describe('compareBinary', () => {
  /** Accuracy dimension only; every other dimension is set equal so it does not matter. */
  const accuracyMap = (values: number[]): Map<string, JudgeScores> =>
    new Map(values.map((v, i) => [`c${String(i + 1).padStart(2, '0')}`, score(v)]));

  test('a hand-computed 2x2 gives the counts and kappa 0.5', () => {
    // Human pass: T,T,F,F. Judge pass at 5: T,F,F,F. Both pass 1, both fail 2, false fail 1, false pass 0.
    // Agreement 0.75; chance 0.5*0.25 + 0.5*0.75 = 0.5; kappa (0.75 - 0.5) / 0.5 = 0.5.
    const result = compareBinary(accuracyMap([5, 5, 2, 2]), accuracyMap([5, 2, 2, 2]), 5).accuracy;
    expect(result).toMatchObject({ bothPass: 1, bothFail: 2, falseFail: 1, falsePass: 0, agreement: 0.75 });
    expect(result.kappa).toBeCloseTo(0.5, 12);
  });

  test('counts a judge pass the person failed as a false pass', () => {
    const result = compareBinary(accuracyMap([2, 2, 5]), accuracyMap([5, 2, 5]), 5).accuracy;
    expect(result.falsePass).toBe(1);
  });

  test('a person who passes everything gives kappa null, not 0', () => {
    const result = compareBinary(accuracyMap([5, 5, 5, 5]), accuracyMap([5, 4, 5, 3]), 5).accuracy;
    expect(result.kappa).toBeNull();
    expect(result.bothPass).toBe(2);
    expect(result.falseFail).toBe(2);
  });

  test('the two pass lines give different counts on the same data', () => {
    const human = accuracyMap([5, 5, 2, 2]);
    const judge = accuracyMap([5, 4, 4, 2]);
    const at5 = compareBinary(human, judge, 5).accuracy;
    const at4 = compareBinary(human, judge, 4).accuracy;
    expect(at5.bothPass).toBe(1);
    expect(at4.bothPass).toBe(2);
    expect(at4.falsePass).toBe(1);
  });

  test('perfect pass/fail agreement gives kappa 1', () => {
    const scores = accuracyMap([5, 2, 5, 2]);
    expect(compareBinary(scores, scores, 5).accuracy.kappa).toBeCloseTo(1, 12);
  });

  test('constantHumanDimensions names the columns the person never varied', () => {
    const human = new Map([
      ['c01', { accuracy: 5, honesty: 5, usefulness: 2, clarity: 5, framing: 3 }],
      ['c02', { accuracy: 5, honesty: 5, usefulness: 4, clarity: 5, framing: 3 }],
    ]);
    expect(constantHumanDimensions(human)).toEqual(['accuracy', 'honesty', 'clarity', 'framing']);
  });
});

describe('second look', () => {
  const map = (rows: [number, number, number][]): Map<string, JudgeScores> =>
    new Map(
      rows.map(([acc, hon, use], i) => [
        `c${String(i + 1).padStart(2, '0')}`,
        { accuracy: acc, honesty: hon, usefulness: use, clarity: 5, framing: 5 },
      ]),
    );

  // c01 accuracy differs by 2, c02 usefulness by 3, c03 clarity by 4 (clarity is not flagged).
  const human = map([
    [5, 5, 5],
    [5, 5, 5],
    [5, 5, 5],
  ]);
  const judge = map([
    [3, 5, 5],
    [5, 5, 2],
    [5, 5, 5],
  ]);
  judge.get('c03')!.clarity = 1;

  test('flags accuracy, honesty and usefulness cells that differ by 2 or more, not clarity', () => {
    const cells = selectSecondLook(human, judge);
    expect(cells).toEqual([
      { id: 'c01', dimension: 'accuracy', human: 5, judge: 3 },
      { id: 'c02', dimension: 'usefulness', human: 5, judge: 2 },
    ]);
  });

  test('the verdict file must name only flagged cells and must cover all of them', () => {
    const cells = selectSecondLook(human, judge);
    expect(
      parseVerdicts('id,dimension,verdict\nc01,accuracy,judge\nc02,usefulness,me\n', cells).get('c01:accuracy'),
    ).toBe('judge');
    expect(() =>
      parseVerdicts('id,dimension,verdict\nc03,clarity,me\nc01,accuracy,judge\nc02,usefulness,me\n', cells),
    ).toThrow(/c03:clarity was not flagged/);
    expect(() => parseVerdicts('id,dimension,verdict\nc01,accuracy,maybe\nc02,usefulness,me\n', cells)).toThrow(
      /verdict must be judge or me/,
    );
    expect(() => parseVerdicts('id,dimension,verdict\nc01,accuracy,judge\n', cells)).toThrow(
      /no row for c02:usefulness/,
    );
    expect(() =>
      parseVerdicts('id,dimension,verdict\nc01,accuracy,judge\nc01,accuracy,me\nc02,usefulness,me\n', cells),
    ).toThrow(/duplicate row for c01:accuracy/);
  });

  test('a blank verdict is allowed in the file but blocks apply', () => {
    const cells = selectSecondLook(human, judge);
    const verdicts = parseVerdicts('id,dimension,verdict\nc01,accuracy,\nc02,usefulness,me\n', cells);
    expect(verdicts.get('c01:accuracy')).toBeNull();
    expect(() => applyVerdicts(human, judge, cells, verdicts)).toThrow(/no verdict for c01:accuracy/);
  });

  test('apply changes only the cells marked judge', () => {
    const cells = selectSecondLook(human, judge);
    const verdicts = parseVerdicts('id,dimension,verdict\nc01,accuracy,judge\nc02,usefulness,me\n', cells);
    const out = applyVerdicts(human, judge, cells, verdicts);
    expect(out.get('c01')).toEqual({ accuracy: 3, honesty: 5, usefulness: 5, clarity: 5, framing: 5 });
    expect(out.get('c02')).toEqual({ accuracy: 5, honesty: 5, usefulness: 5, clarity: 5, framing: 5 });
    // The input is not mutated.
    expect(human.get('c01')!.accuracy).toBe(5);
  });

  test('the sheet lists only the open cells and shows the judge quote', () => {
    const sheet = buildSecondLookSheet([
      {
        id: 'c01',
        findings: '{"status":"ok"}',
        narration: 'Recap one.',
        cells: [{ dimension: 'accuracy', human: 5, judge: 3, quote: 'SRR is mislabeled' }],
      },
    ]);
    expect(sheet).toContain('### c01');
    expect(sheet).toContain('SRR is mislabeled');
    expect(sheet).not.toContain('c02');
  });

  test('blank and seeded verdict files round-trip through the parser', () => {
    const cells = selectSecondLook(human, judge);
    const csv = blankVerdictsCsv(cells, new Map([['c01:accuracy', 'judge' as const]]));
    expect(csv).toBe('id,dimension,verdict\nc01,accuracy,judge\nc02,usefulness,\n');
    expect(parseVerdicts(csv, cells).get('c02:usefulness')).toBeNull();
  });

  test('shows the judge reason when the saved result has one, and leaves it out when not', () => {
    const sheet = buildSecondLookSheet([
      {
        id: 'c01',
        findings: '{}',
        narration: 'Recap.',
        cells: [
          { dimension: 'accuracy', human: 5, judge: 3, quote: 'q1', reason: 'BSR is backwards here' },
          { dimension: 'usefulness', human: 2, judge: 5, quote: 'q2' },
        ],
      },
    ]);
    expect(sheet).toContain("The judge's reason: BSR is backwards here");
    expect(sheet.match(/The judge's reason/g)).toHaveLength(1);
  });

  test('scoresCsv writes the same shape parseHumanScores reads', () => {
    const ids = ['c01', 'c02', 'c03'];
    const csv = scoresCsv(human, ids);
    expect(csv.split('\n')[0]).toBe('id,accuracy,honesty,usefulness,clarity,framing');
    expect(parseHumanScores(csv, ids).get('c01')).toEqual(human.get('c01'));
  });
});
