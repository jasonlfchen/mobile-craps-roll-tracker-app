import { blankScoresCsv, compare, parseHumanScores, selectSecondLook } from './eval-calibration';
import {
  buildIdeasSheet,
  failAgreement,
  IDEAS_CALIBRATION_RUBRIC,
  MAX_BORDERLINE,
  pickIdeasSample,
  statsLetters,
  type SavedIdeasRun,
} from './ideas-calibration';
import type { IdeasScores } from './ideas-judge';

const scores = (accuracy: number, honesty = 5, faithfulness = 4, usefulness = 4): IdeasScores => ({
  accuracy,
  faithfulness,
  honesty,
  usefulness,
});

const FIXTURES = ['real-july', 'real-october', 'fair-800'];
const idea = {
  name: 'Six and eight',
  bets: 'Place 6 ($30) · Place 8 ($30)',
  rationale: 'The 6 hit in 40% of stretches.',
};

/** 20 runs per log: one failure each, 6 borderline each, the rest 4s and 5s, and one unjudged run. */
function savedRuns(): SavedIdeasRun[] {
  return FIXTURES.flatMap((fixture) =>
    Array.from({ length: 21 }, (_, index): SavedIdeasRun => {
      if (index === 20) return { fixture, index, ideas: [], judge: null };
      const accuracy = index === 0 ? 2 : index <= 6 ? 3 : index % 2 ? 4 : 5;
      return { fixture, index, ideas: [idea], judge: { scores: scores(accuracy) } };
    }),
  );
}

describe('pickIdeasSample', () => {
  const sample = pickIdeasSample(savedRuns(), 1);

  test('takes 30 judged runs: every failure, capped borderline runs, then 4s and 5s across the logs', () => {
    expect(sample).toHaveLength(30);
    expect(sample.filter((s) => s.judgeScores.accuracy <= 2)).toHaveLength(3);
    expect(sample.filter((s) => s.judgeScores.accuracy === 3)).toHaveLength(MAX_BORDERLINE);
    for (const fixture of FIXTURES) {
      expect(sample.filter((s) => s.fixture === fixture).length).toBeGreaterThanOrEqual(8);
    }
    expect(sample.every((s) => s.ideas.length > 0)).toBe(true);
    expect(new Set(sample.map((s) => `${s.fixture}:${s.index}`)).size).toBe(30);
  });

  test('numbers the ids in shuffled order, the same for the same seed', () => {
    expect(sample.map((s) => s.id)).toEqual(Array.from({ length: 30 }, (_, i) => `i${String(i + 1).padStart(2, '0')}`));
    expect(pickIdeasSample(savedRuns(), 1)).toEqual(sample);
    expect(pickIdeasSample(savedRuns(), 2)).not.toEqual(sample);
  });

  test('refuses a result with too few judged runs', () => {
    expect(() => pickIdeasSample(savedRuns().slice(0, 10), 1)).toThrow('need 30 judged runs, found 10');
  });
});

describe('buildIdeasSheet', () => {
  const sample = pickIdeasSample(savedRuns(), 1);
  const stats = Object.fromEntries(FIXTURES.map((f) => [f, `First-half stats:\n{"rolls":400,"log":"${f.length}"}`]));
  const sheet = buildIdeasSheet(sample, stats);

  test('shows the anchors, each log’s stats once under a letter, and every run’s ideas', () => {
    expect(sheet).toContain('**accuracy** (Accuracy, weight 35)');
    expect(sheet).toContain('score the weakest idea');
    expect(sheet.match(/### Stats [A-C]\n/g)).toHaveLength(3);
    expect(sheet.match(/First-half stats:/g)).toHaveLength(3);
    for (const item of sample) expect(sheet).toContain(`### ${item.id} (Stats `);
    expect(sheet).toContain('Bets: Place 6 ($30) · Place 8 ($30)');
  });

  test('never shows a fixture name or the judge’s scores', () => {
    for (const fixture of FIXTURES) expect(sheet).not.toContain(fixture);
    expect(sheet).not.toMatch(/judgeScores|"accuracy":/);
  });

  test('letters follow sorted fixture names, not the sample order', () => {
    expect([...statsLetters(['real-october', 'fair-800', 'real-july'])]).toEqual([
      ['fair-800', 'A'],
      ['real-july', 'B'],
      ['real-october', 'C'],
    ]);
  });
});

describe('ideas rubric with the shared comparison', () => {
  const ids = ['i01', 'i02', 'i03', 'i04'];
  const judge = new Map(ids.map((id, i) => [id, scores([2, 3, 5, 5][i])]));

  test('reads and writes four-dimension score files', () => {
    const blank = blankScoresCsv(ids, IDEAS_CALIBRATION_RUBRIC);
    expect(blank.split('\n')[0]).toBe('id,accuracy,faithfulness,honesty,usefulness');
    expect(blank.split('\n')[1]).toBe('i01,,,,');
    const csv = 'id,accuracy,faithfulness,honesty,usefulness\n' + ids.map((id) => `${id},5,4,5,4`).join('\n');
    expect(parseHumanScores(csv, ids, IDEAS_CALIBRATION_RUBRIC).get('i02')).toEqual(scores(5));
    expect(() => parseHumanScores(csv, ids)).toThrow(/header must be/);
  });

  test('agrees fully with itself and flags only the second-look dimensions', () => {
    const self = compare(judge, judge, IDEAS_CALIBRATION_RUBRIC);
    expect(self.dimensions.accuracy.exact).toBe(1);
    expect(self.dimensions.accuracy.quadraticKappa).toBe(1);
    const human = new Map(ids.map((id) => [id, scores(5, 5, 4, 1)]));
    const cells = selectSecondLook(human, judge, 2, IDEAS_CALIBRATION_RUBRIC);
    // Usefulness differs by 3 on every run but is not adjudicated.
    expect(cells.map((c) => `${c.id}:${c.dimension}`)).toEqual(['i01:accuracy', 'i02:accuracy']);
  });
});

describe('failAgreement', () => {
  test('applies the eval’s fail rule to both raters', () => {
    const judge = new Map([
      ['i01', scores(2)],
      ['i02', scores(5)],
      ['i03', scores(5)],
      ['i04', scores(5, 2)],
    ]);
    const human = new Map([
      ['i01', scores(2)],
      ['i02', scores(2)],
      ['i03', scores(4)],
      ['i04', scores(5)],
    ]);
    expect(failAgreement(human, judge)).toEqual({
      n: 4,
      bothFail: 1,
      bothPass: 1,
      judgeFailsPersonPasses: 1,
      judgePassesPersonFails: 1,
      agreement: 0.5,
    });
  });
});
