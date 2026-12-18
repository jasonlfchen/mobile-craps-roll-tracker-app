import type { CoachReport, Finding, RatioComparison, SessionFinding, SubjectFinding } from './findings';

const oneDecimal = (value: number) => value.toFixed(1);

function describeSubject(f: SubjectFinding): string {
  const direction = f.direction === 'above' ? 'above' : 'below';
  return `${f.label} ran ${direction}: ${f.observed} rolls, ${oneDecimal(f.expected)} expected`;
}

function describeRatio(name: string, r: RatioComparison): string {
  if (r.observed == null) return `${name}: no sevens yet, probable ${r.expected}`;
  return `${name} ${r.observed.toFixed(2)} against a probable ${r.expected} (${r.direction})`;
}

function describeSession(f: SessionFinding): string[] {
  return [f.srr ? describeRatio('SRR', f.srr) : null, f.bsr ? describeRatio('BSR', f.bsr) : null].filter(
    (line): line is string => line !== null,
  );
}

/** Plain-language lines for the findings, one per subject and up to two for the session. No model needed. */
export function describeFindings(findings: readonly Finding[]): string[] {
  return findings.flatMap((f) => (f.kind === 'session' ? describeSession(f) : [describeSubject(f)]));
}

/** The line shown instead of findings when there are too few rolls. */
export function describeInsufficient(rollCount: number, minRolls: number): string {
  return `${rollCount} of ${minRolls} rolls so far. The recap starts at ${minRolls} rolls.`;
}

/** The summary and detail lines for a report, shown before any recap is requested. */
export function describeReport(report: CoachReport): { summary: string; lines: string[] } {
  if (report.status === 'insufficient-rolls') {
    return { summary: describeInsufficient(report.rollCount, report.minRolls), lines: [] };
  }
  if (report.findings.length === 0) {
    return { summary: `Nothing stood out in ${report.rollCount} rolls.`, lines: [] };
  }
  return { summary: `Worth a look in ${report.rollCount} rolls:`, lines: describeFindings(report.findings) };
}
