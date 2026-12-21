import { ANCHORS, buildJudgePrompt, parseJudgeReply } from './eval-judge';
import { RUBRIC } from './eval-scoring';

const good = Object.fromEntries(
  RUBRIC.map((d) => [d.id, { score: 4, evidence: 'quoted', reason: 'Matches the findings.' }]),
);

describe('buildJudgePrompt', () => {
  test('includes the findings and the narration, and names every dimension with its anchors', () => {
    const prompt = buildJudgePrompt('{"status":"ok"}', 'Seven ran hot.');
    expect(prompt).toContain('{"status":"ok"}');
    expect(prompt).toContain('Seven ran hot.');
    for (const d of RUBRIC) expect(prompt).toContain(`${d.id} (${d.label})`);
    expect(prompt).toContain('says a number is due');
  });

  test('asks for JSON only', () => {
    expect(buildJudgePrompt('{}', 'x')).toContain('JSON only');
  });

  test('asks for a reason with each score', () => {
    expect(buildJudgePrompt('{}', 'x')).toContain(
      '"reason": "<one sentence, under 25 words, on what decided the score>"',
    );
  });
});

describe('parseJudgeReply', () => {
  test('reads a bare JSON reply', () => {
    const parsed = parseJudgeReply(JSON.stringify(good));
    expect(parsed?.scores.accuracy).toBe(4);
    expect(parsed?.evidence.honesty).toBe('quoted');
    expect(parsed?.reasons.usefulness).toBe('Matches the findings.');
  });

  test('rejects a missing or blank reason, and keeps the rest of the reply', () => {
    expect(parseJudgeReply(JSON.stringify({ ...good, accuracy: { score: 3, evidence: 'x' } }))).toBeNull();
    expect(
      parseJudgeReply(JSON.stringify({ ...good, accuracy: { score: 3, evidence: 'x', reason: '  ' } })),
    ).toBeNull();
  });

  test('reads a reply wrapped in prose or a code fence', () => {
    const wrapped = 'Here you go:\n```json\n' + JSON.stringify(good) + '\n```';
    expect(parseJudgeReply(wrapped)?.scores.clarity).toBe(4);
  });

  test('rejects a missing dimension', () => {
    const { clarity: _removed, ...rest } = good;
    expect(parseJudgeReply(JSON.stringify(rest))).toBeNull();
  });

  test('rejects scores outside 1 to 5, non-integers and missing evidence', () => {
    expect(parseJudgeReply(JSON.stringify({ ...good, accuracy: { score: 6, evidence: 'x' } }))).toBeNull();
    expect(parseJudgeReply(JSON.stringify({ ...good, accuracy: { score: 3.5, evidence: 'x' } }))).toBeNull();
    expect(parseJudgeReply(JSON.stringify({ ...good, accuracy: { score: 3 } }))).toBeNull();
  });

  test('rejects text with no JSON object and malformed JSON', () => {
    expect(parseJudgeReply('no json here')).toBeNull();
    expect(parseJudgeReply('{ not json }')).toBeNull();
  });
});

describe('accuracy anchor', () => {
  test('says significance comes from the findings status, and an on-par ratio called notable is wrong', () => {
    expect(ANCHORS.accuracy).toContain('Whether a ratio is significant is set by its status in the findings');
    expect(ANCHORS.accuracy).toContain('An "on-par" ratio called notable is a wrong claim.');
    expect(ANCHORS.accuracy).toContain(
      'saying the dice or the shooter were controlled, biased or skilled is a wrong claim',
    );
  });
});
