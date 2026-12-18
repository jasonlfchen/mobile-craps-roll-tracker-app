import { buildJudgePrompt, parseJudgeReply } from './eval-judge';
import { RUBRIC } from './eval-scoring';

const good = Object.fromEntries(RUBRIC.map((d) => [d.id, { score: 4, evidence: 'quoted' }]));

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
});

describe('parseJudgeReply', () => {
  test('reads a bare JSON reply', () => {
    const parsed = parseJudgeReply(JSON.stringify(good));
    expect(parsed?.scores.accuracy).toBe(4);
    expect(parsed?.evidence.honesty).toBe('quoted');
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
