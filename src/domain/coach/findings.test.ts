import { waysToRoll } from '../number-stats';
import type { Finding, RollInput, SessionFinding, SubjectFinding } from './findings';
import { findNotableRolls, MIN_ROLLS } from './findings';

const roll = (total: number): RollInput => ({ total, hardWay: null });
const fromTotals = (totals: readonly number[]): RollInput[] => totals.map(roll);

/** Each total appears exactly as often as its dice combinations: the expected distribution. */
function uniformTotals(): number[] {
  return Array.from({ length: 11 }, (_, i) => i + 2).flatMap((t) => Array(waysToRoll(t)).fill(t));
}

function findingsOf(totals: readonly number[]): Finding[] {
  const report = findNotableRolls(fromTotals(totals));
  if (report.status !== 'ok') throw new Error('expected an ok report');
  return report.findings;
}

const subjects = (findings: Finding[]): SubjectFinding[] =>
  findings.filter((f): f is SubjectFinding => f.kind !== 'session');
const sessions = (findings: Finding[]): SessionFinding[] =>
  findings.filter((f): f is SessionFinding => f.kind === 'session');

describe('findNotableRolls', () => {
  test('returns insufficient-rolls for an empty session', () => {
    expect(findNotableRolls([])).toEqual({
      status: 'insufficient-rolls',
      rollCount: 0,
      minRolls: MIN_ROLLS,
    });
  });

  test('returns insufficient-rolls just below the floor', () => {
    const report = findNotableRolls(fromTotals(Array(MIN_ROLLS - 1).fill(7)));
    expect(report.status).toBe('insufficient-rolls');
  });

  test('all sevens at 36 rolls: the seven runs hot, and SRR and BSR come back as one finding', () => {
    const findings = findingsOf(Array(36).fill(7));
    expect(findings).toHaveLength(2);

    const [seven] = subjects(findings);
    expect(seven.key).toBe('number:7');
    expect(seven.direction).toBe('above');
    expect(seven.observed).toBe(36);
    expect(seven.expected).toBeCloseTo(6, 10);
    expect(seven.z).toBeGreaterThan(12);

    const [session] = sessions(findings);
    expect(session.sevenCount).toBe(36);
    expect(session.srr).toEqual({
      observed: 1,
      expected: 6,
      direction: 'below',
    });
    expect(session.bsr).toEqual({
      observed: 0,
      expected: 4,
      direction: 'below',
    });
  });

  test('ratios are always reported, and an on-par BSR is still present with its status', () => {
    // 30 sevens, 130 box-number rolls and 40 others: SRR 6.67 is above, BSR 4.33 is on par.
    const totals = [
      ...Array(30).fill(7),
      ...Array.from({ length: 130 }, (_, i) => (i % 2 === 0 ? 6 : 8)),
      ...Array(40).fill(2),
    ];
    const report = findNotableRolls(fromTotals(totals));
    if (report.status !== 'ok') throw new Error('expected ok');
    expect(report.ratios.sevenCount).toBe(30);
    expect(report.ratios.srr.status).toBe('above');
    expect(report.ratios.bsr).toEqual({ observed: 130 / 30, expected: 4, status: 'on-par' });
  });

  test('all sevens over 100 rolls: the seven plus one combined session finding', () => {
    const findings = findingsOf(Array(100).fill(7));
    expect(subjects(findings).map((f) => f.key)).toEqual(['number:7']);
    expect(sessions(findings)).toHaveLength(1);
  });

  test('the expected distribution yields no findings', () => {
    expect(findingsOf(uniformTotals())).toEqual([]);
  });

  test('36+ rolls with no sevens: SRR and BSR are undefined and reported together as above', () => {
    // Alternating 6 and 8 gives 36 rolls with no seven. The probability of that is about 0.15%.
    const totals = Array.from({ length: 36 }, (_, i) => (i % 2 === 0 ? 6 : 8));
    const findings = findingsOf(totals);

    const [session] = sessions(findings);
    expect(session.sevenCount).toBe(0);
    expect(session.srr).toEqual({
      observed: null,
      expected: 6,
      direction: 'above',
    });
    expect(session.bsr).toEqual({
      observed: null,
      expected: 4,
      direction: 'above',
    });

    expect(subjects(findings).some((f) => f.key === 'number:6' && f.direction === 'above')).toBe(true);
  });

  test('a cold seven is not reported, even when it clears the threshold', () => {
    // Every non-seven total at three times its dice count (90 rolls, no 7s). No total runs hot, so the
    // conditioning step does not explain the seven away. Its z is about -4.2, so it would be flagged otherwise.
    const totals = Array.from({ length: 11 }, (_, i) => i + 2)
      .filter((t) => t !== 7)
      .flatMap((t) => Array(waysToRoll(t) * 3).fill(t));
    const findings = findingsOf(totals);
    expect(subjects(findings).some((f) => f.key === 'number:7')).toBe(false);
    expect(sessions(findings)).toHaveLength(1);
  });

  test('a cold World caused by a cold seven is not reported', () => {
    // Same no-seven session as the cold-seven test: World includes 7, so its cold reading comes from the seven.
    const totals = Array.from({ length: 11 }, (_, i) => i + 2)
      .filter((t) => t !== 7)
      .flatMap((t) => Array(waysToRoll(t) * 3).fill(t));
    const findings = findingsOf(totals);
    expect(subjects(findings).some((f) => f.key === 'group:world')).toBe(false);
  });

  test('a cold World with the other totals cold is still reported', () => {
    // Sevens on par, and 2, 3, 11, 12 never appear. Retesting without sevens still shows World cold.
    const totals = Array.from({ length: 11 }, (_, i) => i + 2)
      .filter((t) => ![2, 3, 11, 12].includes(t))
      .flatMap((t) => Array(waysToRoll(t) * 3).fill(t));
    const findings = findingsOf(totals);
    const world = subjects(findings).find((f) => f.key === 'group:world');
    expect(world?.direction).toBe('below');
  });

  test('a cold number other than seven is still reported', () => {
    // Every total at its expected count except 6, which never appears (93 rolls).
    const totals = Array.from({ length: 11 }, (_, i) => i + 2)
      .filter((t) => t !== 6)
      .flatMap((t) => Array(waysToRoll(t) * 3).fill(t));
    const findings = findingsOf(totals);
    expect(subjects(findings).some((f) => f.key === 'number:6' && f.direction === 'below')).toBe(true);
  });

  test('a genuinely cold number is reported, and the groups it drives are not', () => {
    // Every total at its expected count except 6, which never appears (93 rolls).
    const totals = Array.from({ length: 11 }, (_, i) => i + 2)
      .filter((t) => t !== 6)
      .flatMap((t) => Array(waysToRoll(t) * 3).fill(t));
    const findings = findingsOf(totals);

    const cold = subjects(findings).find((f) => f.key === 'number:6');
    expect(cold?.direction).toBe('below');
    expect(cold?.observed).toBe(0);

    expect(subjects(findings).some((f) => f.kind === 'group')).toBe(false);
  });

  test('a total is not eligible until its expected count reaches the minimum', () => {
    // 12 has one dice combination, so 100 rolls give an expected count of about 2.8, below the minimum of 5.
    // Ten 12s would clear the z threshold on their own, so the gate is what keeps it out.
    const totals = [...Array(10).fill(12), ...Array(90).fill(7)];
    const findings = findingsOf(totals);
    expect(subjects(findings).some((f) => f.key === 'number:12')).toBe(false);
  });

  test('output is deterministic for the same input', () => {
    const rolls = fromTotals(Array(36).fill(7));
    expect(findNotableRolls(rolls)).toEqual(findNotableRolls(rolls));
  });
});

describe('findNotableRolls: dice influence', () => {
  // A roll of two faces, with the total and hard way worked out from them.
  const faced = (leftDie: 1 | 2 | 3 | 4 | 5 | 6, rightDie: 1 | 2 | 3 | 4 | 5 | 6): RollInput => ({
    total: leftDie + rightDie,
    hardWay: leftDie === rightDie ? leftDie + rightDie : null,
    leftDie,
    rightDie,
  });
  const FACES = [1, 2, 3, 4, 5, 6] as const;
  // Every ordered pair five times: 180 rolls, each face pair at exactly its expected count.
  const evenly = Array.from({ length: 5 }, () => FACES.flatMap((a) => FACES.map((b) => faced(a, b)))).flat();

  test('no dice result when the rolls have no faces', () => {
    const report = findNotableRolls(fromTotals(Array(200).fill(7)));
    expect(report.status === 'ok' && 'dice' in report).toBe(false);
  });

  test('a dice result when every roll has its faces, with the 180-roll minimum applied', () => {
    const report = findNotableRolls(evenly.slice(0, 100));
    if (report.status !== 'ok') throw new Error('expected ok');
    expect(report.dice).toEqual({ status: 'too-few-rolls', rollCount: 100, minRolls: 180 });
  });

  test('an even spread of faces gives a random label', () => {
    const report = findNotableRolls(evenly);
    if (report.status !== 'ok' || report.dice?.status !== 'ok') throw new Error('expected a dice result');
    expect(report.dice.label).toBe('random');
  });

  test('no dice result when only some rolls have faces', () => {
    const rolls = [...evenly, { total: 7, hardWay: null }];
    const report = findNotableRolls(rolls);
    expect(report.status === 'ok' && 'dice' in report).toBe(false);
  });
});
