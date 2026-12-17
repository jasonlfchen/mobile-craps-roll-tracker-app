import { findNotableRolls, type RollInput } from './findings';
import { parseCoachPayload } from './payload';
import { buildFindingsMessage } from './prompt';

const fromTotals = (totals: readonly number[]): RollInput[] => totals.map((total) => ({ total, hardWay: null }));

/** The JSON the client sends: a real report, serialized exactly as the prompt module builds it. */
function clientJson(totals: readonly number[]): Record<string, unknown> {
  return JSON.parse(buildFindingsMessage(findNotableRolls(fromTotals(totals))));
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

  test('rejects two session findings', () => {
    const session = (ok().findings as Record<string, unknown>[]).find((f) => f.kind === 'session');
    expect(parseCoachPayload(ok({ findings: [session, session] }))).toBeNull();
  });

  test('rejects a session finding with neither ratio', () => {
    const bad = { kind: 'session', srr: null, bsr: null, sevenCount: 0 };
    expect(parseCoachPayload(ok({ findings: [bad] }))).toBeNull();
  });

  test('accepts a session ratio with no value yet (no sevens)', () => {
    const session = {
      kind: 'session',
      srr: { observed: null, expected: 6, direction: 'above' },
      bsr: null,
      sevenCount: 0,
    };
    expect(parseCoachPayload(ok({ findings: [session] }))).not.toBeNull();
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
