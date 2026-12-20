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

  test('all sevens sends the seven as a finding and both ratios in session, rounded for quoting', () => {
    const report = findNotableRolls(fromTotals(Array(36).fill(7)));
    const payload = JSON.parse(buildFindingsMessage(report)) as CoachPayload;
    if (payload.status !== 'ok') throw new Error('expected ok');

    expect(payload.findings).toHaveLength(1);
    expect(payload.findings[0]).toMatchObject({
      kind: 'number',
      label: '7',
      direction: 'above',
      observed: 36,
      expected: 6,
    });
    expect(payload.session).toEqual({
      sevenCount: 36,
      srr: { observed: 1, expected: 6, status: 'below' },
      bsr: { observed: 0, expected: 4, status: 'below' },
    });
  });

  test('a session with no sevens sends null ratios rather than inventing a value', () => {
    const totals = Array.from({ length: 36 }, (_, i) => (i % 2 === 0 ? 6 : 8));
    const payload = JSON.parse(buildFindingsMessage(findNotableRolls(fromTotals(totals)))) as CoachPayload;
    if (payload.status !== 'ok') throw new Error('expected ok');

    expect(payload.session).toMatchObject({
      sevenCount: 0,
      srr: { observed: null, status: 'above' },
    });
  });

  test('an on-par ratio is still sent, with its status, so the recap can quote it', () => {
    // The ordinary-200 case from the calibration sheet: SRR 6.67 is above, BSR 4.33 is on par.
    const totals = [
      ...Array(30).fill(7),
      ...Array.from({ length: 130 }, (_, i) => (i % 2 === 0 ? 6 : 8)),
      ...Array(40).fill(2),
    ];
    const payload = JSON.parse(buildFindingsMessage(findNotableRolls(fromTotals(totals)))) as CoachPayload;
    if (payload.status !== 'ok') throw new Error('expected ok');

    expect(payload.session.srr).toEqual({ observed: 6.67, expected: 6, status: 'above' });
    expect(payload.session.bsr).toEqual({ observed: 4.33, expected: 4, status: 'on-par' });
  });

  test('sends findings and session only, never the raw rolls', () => {
    const totals = Array(36).fill(7);
    const message = buildFindingsMessage(findNotableRolls(fromTotals(totals)));
    const payload = JSON.parse(message) as Record<string, unknown>;
    expect(Object.keys(payload).sort()).toEqual(['findings', 'rollCount', 'session', 'status']);
    expect(message).not.toContain('"totals"');
  });

  test('an ok report with no findings still sends both ratios', () => {
    const totals = Array.from({ length: 11 }, (_, i) => i + 2).flatMap((t) => Array(waysToRoll(t)).fill(t));
    const payload = JSON.parse(buildFindingsMessage(findNotableRolls(fromTotals(totals)))) as CoachPayload;
    expect(payload).toEqual({
      status: 'ok',
      rollCount: 36,
      session: {
        sevenCount: 6,
        srr: { observed: 6, expected: 6, status: 'on-par' },
        bsr: { observed: 4, expected: 4, status: 'on-par' },
      },
      findings: [],
    });
  });
});
