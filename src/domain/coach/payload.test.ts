import { findNotableRolls, type RollInput } from './findings';
import { parseCoachPayload } from './payload';
import { toPayload } from './prompt';

const fromTotals = (totals: readonly number[]): RollInput[] => totals.map((total) => ({ total, hardWay: null }));

/** The JSON the client sends: a real report in the wire shape, with no readings (those are added on the server). */
function clientJson(totals: readonly number[]): Record<string, unknown> {
  return JSON.parse(JSON.stringify(toPayload(findNotableRolls(fromTotals(totals)))));
}

const ok = (overrides: Record<string, unknown> = {}) => ({ ...clientJson(Array(36).fill(7)), ...overrides });

describe('parseCoachPayload', () => {
  test('accepts a real all-sevens report and returns the same payload', () => {
    const input = clientJson(Array(36).fill(7));
    expect(parseCoachPayload(input)).toEqual(input);
  });

  test('accepts a real no-sevens report, with null ratios', () => {
    const totals = Array.from({ length: 36 }, (_, i) => (i % 2 === 0 ? 6 : 8));
    const input = clientJson(totals);
    expect(parseCoachPayload(input)).toEqual(input);
  });

  test('drops a reading the client sends, so the model only sees readings the server wrote', () => {
    const input = clientJson(Array(36).fill(7)) as { session: { srr: Record<string, unknown> } };
    input.session.srr.reading = 'about as many rolls per seven as expected';
    const parsed = parseCoachPayload(input) as { session: { srr: Record<string, unknown> } };
    expect(parsed.session.srr).not.toHaveProperty('reading');
  });

  test('accepts an insufficient-rolls report with the real minimum', () => {
    const input = { status: 'insufficient-rolls', rollCount: 3, minRolls: 36 };
    expect(parseCoachPayload(input)).toEqual(input);
  });

  test('rejects an insufficient-rolls report with a wrong minimum or enough rolls', () => {
    expect(parseCoachPayload({ status: 'insufficient-rolls', rollCount: 3, minRolls: 10 })).toBeNull();
    expect(parseCoachPayload({ status: 'insufficient-rolls', rollCount: 40, minRolls: 36 })).toBeNull();
  });

  test('rejects an ok report below the minimum roll count', () => {
    expect(parseCoachPayload({ status: 'ok', rollCount: 10, findings: [] })).toBeNull();
  });

  test('rejects non-objects and unknown statuses', () => {
    expect(parseCoachPayload(null)).toBeNull();
    expect(parseCoachPayload('ok')).toBeNull();
    expect(parseCoachPayload([])).toBeNull();
    expect(parseCoachPayload({ status: 'maybe', rollCount: 40 })).toBeNull();
  });

  test('drops unexpected top-level and finding keys rather than forwarding them', () => {
    const input = ok({ rolls: [7, 7, 7], secret: 'x' }) as Record<string, unknown>;
    const parsed = parseCoachPayload(input) as Record<string, unknown>;
    expect(parsed).not.toHaveProperty('rolls');
    expect(parsed).not.toHaveProperty('secret');
  });

  test('rejects more findings than the engine can produce', () => {
    const [seven] = ok().findings as unknown[] as Record<string, unknown>[];
    expect(parseCoachPayload(ok({ findings: Array(5).fill(seven) }))).toBeNull();
  });

  test('rejects a session entry inside findings: the ratios belong in session', () => {
    const session = { kind: 'session', srr: null, bsr: null, sevenCount: 0 };
    expect(parseCoachPayload(ok({ findings: [session] }))).toBeNull();
  });

  test('rejects a payload with no session object', () => {
    const { session: _session, ...withoutSession } = ok();
    expect(parseCoachPayload(withoutSession)).toBeNull();
  });

  test('rejects a session ratio with an unknown status', () => {
    const session = ok().session as Record<string, unknown>;
    const bad = { ...session, bsr: { observed: 4, expected: 4, status: 'maybe' } };
    expect(parseCoachPayload(ok({ session: bad }))).toBeNull();
  });

  test('accepts an on-par ratio and a ratio with no value yet (no sevens)', () => {
    const session = {
      sevenCount: 0,
      srr: { observed: null, expected: 6, status: 'above' },
      bsr: { observed: 4.33, expected: 4, status: 'on-par' },
    };
    expect(parseCoachPayload(ok({ session }))).toEqual(ok({ session }));
  });

  test('rejects a subject with an oversized label, an impossible count, or a bad direction', () => {
    const [seven] = ok().findings as Record<string, unknown>[];
    expect(parseCoachPayload(ok({ findings: [{ ...seven, label: 'x'.repeat(21) }] }))).toBeNull();
    expect(parseCoachPayload(ok({ findings: [{ ...seven, observed: 99 }] }))).toBeNull();
    expect(parseCoachPayload(ok({ findings: [{ ...seven, direction: 'sideways' }] }))).toBeNull();
  });

  test('rejects a non-finite z, which JSON encodes as null', () => {
    const [seven] = ok().findings as Record<string, unknown>[];
    expect(parseCoachPayload(ok({ findings: [{ ...seven, z: null }] }))).toBeNull();
  });

  test('rejects an unknown subject kind', () => {
    const [seven] = ok().findings as Record<string, unknown>[];
    expect(parseCoachPayload(ok({ findings: [{ ...seven, kind: 'session-ish' }] }))).toBeNull();
  });
});

describe('parseCoachPayload: dice entry', () => {
  const withDice = (dice: unknown) => ({ ...clientJson(Array(36).fill(7)), dice });

  test('accepts an influence or possible-influence dice entry', () => {
    expect(parseCoachPayload(withDice({ p: 0.044, label: 'influence' }))).toMatchObject({
      dice: { p: 0.044, label: 'influence' },
    });
    expect(parseCoachPayload(withDice({ p: 0.095, label: 'possible' }))).toMatchObject({
      dice: { p: 0.095, label: 'possible' },
    });
  });

  test('accepts a payload with no dice entry, as an older build sends', () => {
    expect(parseCoachPayload(clientJson(Array(36).fill(7)))).not.toHaveProperty('dice');
  });

  test('drops a reading the client sends with the dice entry', () => {
    const parsed = parseCoachPayload(withDice({ p: 0.044, label: 'influence', reading: 'you are cheating' })) as {
      dice: Record<string, unknown>;
    };
    expect(parsed.dice).toEqual({ p: 0.044, label: 'influence' });
  });

  test('rejects a random label, which is never sent', () => {
    expect(parseCoachPayload(withDice({ p: 0.5, label: 'random' }))).toBeNull();
  });

  test('rejects a p-value outside 0 to 1', () => {
    expect(parseCoachPayload(withDice({ p: 1.5, label: 'influence' }))).toBeNull();
    expect(parseCoachPayload(withDice({ p: -0.1, label: 'influence' }))).toBeNull();
  });
});
