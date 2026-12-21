import { waysToRoll } from '../number-stats';
import { findNotableRolls, type RollInput } from './findings';
import {
  BANNED_PHRASES,
  buildFindingsMessage,
  buildSystemPrompt,
  diceReading,
  formatPayload,
  ratioReading,
  toPayload,
  type CoachPayload,
} from './prompt';
import { JULY_2025, OCTOBER_2025 } from '../__fixtures__/bonetracker-sessions';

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
    expect(prompt).toContain(
      'Box numbers are 4, 5, 6, 8, 9, 10. A probable BSR is 4, so a higher BSR means more box-number rolls per seven than expected.',
    );
  });

  test('only the findings list names specific items; a ratio may stand out only when above or below', () => {
    const prompt = buildSystemPrompt();
    expect(prompt).toContain('Describe each item in `findings`, and only those, as a result that stood out');
    expect(prompt).toContain('A ratio with status "above" or "below" may be described as standing out');
    expect(prompt).toContain('A ratio with status "on-par" is ordinary: do not call it notable.');
    expect(prompt).toContain('If `findings` is empty, say that no number, bet group or hard way stood out');
  });

  test('does not call a flagged finding normal variation', () => {
    const prompt = buildSystemPrompt();
    expect(prompt).not.toContain('as chance or normal variation');
    expect(prompt).toContain('Do not call a finding normal or ordinary variation');
  });

  test('tells the model to quote each ratio reading as written, and says what a higher BSR means', () => {
    const prompt = buildSystemPrompt();
    expect(prompt).toContain('Use each ratio\'s "reading" as written');
    expect(prompt).toContain('a higher BSR means more box-number rolls per seven than expected');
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
      srr: {
        observed: 1,
        expected: 6,
        status: 'below',
        reading: 'fewer rolls per seven than expected, so sevens came more often',
      },
      bsr: { observed: 0, expected: 4, status: 'below', reading: 'fewer box-number rolls per seven than expected' },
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

    expect(payload.session.srr).toEqual({
      observed: 6.67,
      expected: 6,
      status: 'above',
      reading: 'more rolls per seven than expected, so sevens came less often',
    });
    expect(payload.session.bsr).toEqual({
      observed: 4.33,
      expected: 4,
      status: 'on-par',
      reading: 'about as many box-number rolls per seven as expected',
    });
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
        srr: { observed: 6, expected: 6, status: 'on-par', reading: 'about as many rolls per seven as expected' },
        bsr: {
          observed: 4,
          expected: 4,
          status: 'on-par',
          reading: 'about as many box-number rolls per seven as expected',
        },
      },
      findings: [],
    });
  });
});

describe('ratioReading', () => {
  const r = (observed: number | null, status: 'above' | 'below' | 'on-par') => ({ observed, status });

  test('an SRR above its probable value means sevens came less often', () => {
    expect(ratioReading('srr', r(7, 'above'))).toBe('more rolls per seven than expected, so sevens came less often');
  });

  test('an SRR below its probable value means sevens came more often', () => {
    expect(ratioReading('srr', r(4, 'below'))).toBe('fewer rolls per seven than expected, so sevens came more often');
  });

  test('a BSR above its probable value means more box-number rolls, never fewer', () => {
    const reading = ratioReading('bsr', r(4.87, 'above'));
    expect(reading).toBe('more box-number rolls per seven than expected');
    expect(reading).not.toMatch(/fewer|less/);
  });

  test('a BSR below its probable value means fewer box-number rolls per seven', () => {
    expect(ratioReading('bsr', r(3.1, 'below'))).toBe('fewer box-number rolls per seven than expected');
  });

  test('an on-par ratio reads as ordinary for both kinds', () => {
    expect(ratioReading('srr', r(6.2, 'on-par'))).toBe('about as many rolls per seven as expected');
    expect(ratioReading('bsr', r(4.2, 'on-par'))).toBe('about as many box-number rolls per seven as expected');
  });

  test('no seven yet gives an undefined ratio, whatever the status', () => {
    expect(ratioReading('srr', r(null, 'above'))).toBe('no seven has come up yet, so the ratio is not defined');
    expect(ratioReading('bsr', r(null, 'on-par'))).toBe('no seven has come up yet, so the ratio is not defined');
  });
});

describe('dice entry in the payload', () => {
  const faced = JULY_2025.rolls.map(([leftDie, rightDie]) => ({
    total: leftDie + rightDie,
    hardWay: leftDie === rightDie ? leftDie + rightDie : null,
    leftDie,
    rightDie,
  }));
  const julyReport = findNotableRolls(faced);

  test('a spread that is an influence signal is sent with its p and label', () => {
    const payload = toPayload(julyReport) as CoachPayload;
    if (payload.status !== 'ok') throw new Error('expected ok');
    expect(payload.dice).toEqual({ p: expect.any(Number), label: 'influence' });
    expect((payload.dice as { p: number }).p).toBeCloseTo(0.044, 3);
  });

  test('the model message adds the code-written reading, and the system prompt says to use it', () => {
    const message = JSON.parse(formatPayload(toPayload(julyReport))) as { dice: { reading: string } };
    expect(message.dice.reading).toBe(diceReading('influence'));
    expect(buildSystemPrompt()).toContain('added to an existing sentence about the session numbers or a finding');
    expect(buildSystemPrompt()).toContain('Mention dice only when the findings message has a dice entry.');
    expect(buildSystemPrompt()).toContain('This limit is hard: merge sentences rather than exceed it.');
  });

  test('a random spread is not sent at all, so the recap is silent about dice', () => {
    const octoberRolls = OCTOBER_2025.rolls.map(([leftDie, rightDie]) => ({
      total: leftDie + rightDie,
      hardWay: leftDie === rightDie ? leftDie + rightDie : null,
      leftDie,
      rightDie,
    }));
    const payload = toPayload(findNotableRolls(octoberRolls));
    expect(payload.status === 'ok' && 'dice' in payload).toBe(false);
  });

  test('the two readings differ and name no numbers', () => {
    expect(diceReading('influence')).not.toEqual(diceReading('possible'));
    expect(diceReading('influence')).not.toMatch(/\d/);
    expect(diceReading('possible')).not.toMatch(/\d/);
  });
});
