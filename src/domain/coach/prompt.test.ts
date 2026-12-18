import { waysToRoll } from '../number-stats';
import { findNotableRolls, type RollInput } from './findings';
import { BANNED_PHRASES, buildFindingsMessage, buildSystemPrompt, type CoachPayload } from './prompt';

const fromTotals = (totals: readonly number[]): RollInput[] => totals.map((total) => ({ total, hardWay: null }));

describe('buildSystemPrompt', () => {
  const prompt = buildSystemPrompt();

  test('states the independence rule and forbids due-style language', () => {
    expect(prompt).toContain('Each roll is independent');
    for (const phrase of BANNED_PHRASES) {
      expect(prompt).toContain(`"${phrase}"`);
    }
  });

  test('lists the dice combinations for every total, derived from the dice', () => {
    expect(prompt).toContain('- 7: 6 of 36 combinations (16.67%)');
    expect(prompt).toContain('- 2: 1 of 36 combinations (2.78%)');
    expect(prompt).toContain('- 6: 5 of 36 combinations (13.89%)');
  });

  test('defines each bet group with the totals from the code', () => {
    expect(prompt).toContain('- Across: 4, 5, 6, 8, 9, 10');
    expect(prompt).toContain('- World: 2, 3, 7, 11, 12');
  });

  test('defines SRR, BSR and the probable values from the code', () => {
    expect(prompt).toContain('SRR is rolls per seven: total rolls ÷ sevens.');
    expect(prompt).toContain('A probable SRR is 6');
    expect(prompt).toContain('Box numbers are 4, 5, 6, 8, 9, 10. A probable BSR is 4.');
  });

  test('tells the model to use only the numbers it is given', () => {
    expect(prompt).toContain('Use only the numbers in the findings message');
  });

  test('does not include session numbers, which belong in the user message', () => {
    expect(prompt).not.toMatch(/\b36 rolls\b/);
  });
});

describe('buildFindingsMessage', () => {
  test('insufficient rolls gives the minimum and no findings', () => {
    const report = findNotableRolls(fromTotals([7, 7, 7]));
    const payload = JSON.parse(buildFindingsMessage(report)) as CoachPayload;
    expect(payload).toEqual({
      status: 'insufficient-rolls',
      rollCount: 3,
      minRolls: 36,
    });
  });

  test('all sevens sends the seven and the combined session finding, rounded for quoting', () => {
    const report = findNotableRolls(fromTotals(Array(36).fill(7)));
    const payload = JSON.parse(buildFindingsMessage(report)) as CoachPayload;
    if (payload.status !== 'ok') throw new Error('expected ok');

    const [seven, session] = payload.findings;
    expect(seven).toMatchObject({
      kind: 'number',
      label: '7',
      direction: 'above',
      observed: 36,
      expected: 6,
    });
    expect(session).toEqual({
      kind: 'session',
      srr: { observed: 1, expected: 6, direction: 'below' },
      bsr: { observed: 0, expected: 4, direction: 'below' },
      sevenCount: 36,
    });
  });

  test('a session with no sevens sends null ratios rather than inventing a value', () => {
    const totals = Array.from({ length: 36 }, (_, i) => (i % 2 === 0 ? 6 : 8));
    const payload = JSON.parse(buildFindingsMessage(findNotableRolls(fromTotals(totals)))) as CoachPayload;
    if (payload.status !== 'ok') throw new Error('expected ok');

    const session = payload.findings.find((f) => f.kind === 'session');
    expect(session).toMatchObject({
      srr: { observed: null, direction: 'above' },
      sevenCount: 0,
    });
  });

  test('sends findings only, never the raw rolls', () => {
    const totals = Array(36).fill(7);
    const message = buildFindingsMessage(findNotableRolls(fromTotals(totals)));
    const payload = JSON.parse(message) as Record<string, unknown>;
    expect(Object.keys(payload).sort()).toEqual(['findings', 'rollCount', 'status']);
    expect(message).not.toContain('"totals"');
  });

  test('an ok report with no findings says so in the payload', () => {
    const totals = Array.from({ length: 11 }, (_, i) => i + 2).flatMap((t) => Array(waysToRoll(t)).fill(t));
    const payload = JSON.parse(buildFindingsMessage(findNotableRolls(fromTotals(totals)))) as CoachPayload;
    expect(payload).toEqual({ status: 'ok', rollCount: 36, findings: [] });
  });
});
