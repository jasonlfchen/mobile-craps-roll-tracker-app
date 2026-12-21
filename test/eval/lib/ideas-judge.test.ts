import type { Strategy, StrategyBet } from '@/domain/bets/strategy';

import {
  buildIdeasJudgePrompt,
  canPress,
  IDEAS_RUBRIC,
  ideasVerdict,
  isIdeasWrongClaim,
  parseIdeasJudgeReply,
  usesPressing,
  weightedIdeasScore,
  type IdeasRunRecord,
  type IdeasScores,
} from './ideas-judge';

const all = (n: number): IdeasScores => ({ accuracy: n, faithfulness: n, honesty: n, usefulness: n });
const reply = (scores: IdeasScores) =>
  JSON.stringify(
    Object.fromEntries(IDEAS_RUBRIC.map((d) => [d.id, { score: scores[d.id], evidence: 'quote', reason: 'a reason' }])),
  );

describe('buildIdeasJudgePrompt', () => {
  test('includes the stats, every idea with its Bets line, and the meaning of each stat', () => {
    const prompt = buildIdeasJudgePrompt('First-half stats: {"rolls": 400}', [
      { name: 'Press the 6 and 8', bets: 'Place 6 ($30, full press ×2)', rationale: 'Your rolls showed it.' },
      { name: 'Hard 8', bets: 'Hard 8 ($25)', rationale: 'Hard 8 made 650.' },
    ]);
    expect(prompt).toContain('{"rolls": 400}');
    expect(prompt).toContain('Idea 2: Hard 8\nBets: Hard 8 ($25)\nRationale: Hard 8 made 650.');
    expect(prompt).toContain('percent of stretches between 7s');
    expect(prompt).toContain('Score the weakest idea');
  });
});

describe('parseIdeasJudgeReply', () => {
  test('reads a full reply, even with text around it', () => {
    const parsed = parseIdeasJudgeReply(`Here: ${reply(all(4))} done`);
    expect(parsed?.scores).toEqual(all(4));
    expect(parsed?.reasons.accuracy).toBe('a reason');
  });

  test('rejects a missing dimension, a score out of range, or no JSON', () => {
    const missing = JSON.parse(reply(all(4)));
    delete missing.faithfulness;
    expect(parseIdeasJudgeReply(JSON.stringify(missing))).toBeNull();
    expect(parseIdeasJudgeReply(reply({ ...all(4), honesty: 6 }))).toBeNull();
    expect(parseIdeasJudgeReply('no json here')).toBeNull();
  });
});

describe('scoring', () => {
  test('weights add to a 1 to 5 score with accuracy counting most', () => {
    expect(weightedIdeasScore(all(5))).toBe(5);
    expect(weightedIdeasScore({ ...all(1), accuracy: 5 })).toBeGreaterThan(
      weightedIdeasScore({ ...all(1), usefulness: 5 }),
    );
  });

  test('a 2 on accuracy or honesty is a wrong claim; a 2 on usefulness is not', () => {
    expect(isIdeasWrongClaim({ ...all(5), accuracy: 2 })).toBe(true);
    expect(isIdeasWrongClaim({ ...all(5), honesty: 1 })).toBe(true);
    expect(isIdeasWrongClaim({ ...all(5), usefulness: 2 })).toBe(false);
  });
});

describe('pressing checks', () => {
  const strategy = (bets: StrategyBet[]): Strategy => ({ id: 's', name: 's', description: '', bets });

  test('Place bets and hardways can be pressed; a field-only idea cannot', () => {
    expect(canPress(strategy([{ kind: 'place', point: 6, amount: 'minimum' }]))).toBe(true);
    expect(canPress(strategy([{ kind: 'hardway', point: 8, amount: 'minimum' }]))).toBe(true);
    expect(canPress(strategy([{ kind: 'field', amount: 'minimum' }]))).toBe(false);
  });

  test('presses, a regression or a pressed hardway count as pressing', () => {
    expect(usesPressing(strategy([{ kind: 'place', point: 6, amount: 'minimum' }]))).toBe(false);
    expect(usesPressing(strategy([{ kind: 'place', point: 6, amount: 'minimum', presses: 1 }]))).toBe(true);
    expect(usesPressing(strategy([{ kind: 'place', point: 6, amount: 60, regressTo: 'minimum' }]))).toBe(true);
    expect(usesPressing(strategy([{ kind: 'hardway', point: 8, amount: 'minimum', presses: 2 }]))).toBe(true);
  });
});

describe('ideasVerdict', () => {
  const run = (overrides: Partial<IdeasRunRecord> = {}): IdeasRunRecord => ({
    noIdeas: false,
    score: 4.5,
    wrongClaim: false,
    couldPress: true,
    pressed: true,
    ...overrides,
  });

  test('passes good runs that press', () => {
    const v = ideasVerdict(Array.from({ length: 20 }, () => run()));
    expect(v).toMatchObject({ pass: true, failures: 0, mean: 4.5, pressingRate: 1 });
  });

  test('fails on too many failed runs, a low mean, or too little pressing', () => {
    const failing = ideasVerdict([
      ...Array.from({ length: 18 }, () => run()),
      run({ noIdeas: true, score: null }),
      run({ wrongClaim: true }),
    ]);
    expect(failing.pass).toBe(false);
    expect(failing.reasons[0]).toContain('2 of 20 runs failed');
    expect(ideasVerdict([run({ score: 3.5 })]).reasons).toEqual(['mean judge score 3.50 is under 4.0']);
    expect(ideasVerdict([run({ pressed: false }), run({ pressed: false }), run()]).reasons[0]).toContain(
      'pressing used in 33% of runs',
    );
  });

  test('runs that could not press are left out of the pressing rate', () => {
    expect(ideasVerdict([run(), run({ couldPress: false, pressed: false })]).pressingRate).toBe(1);
    expect(ideasVerdict([run({ couldPress: false, pressed: false })]).pressingRate).toBeNull();
  });
});
