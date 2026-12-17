import { MIN_ROLLS } from './findings';
import type { CoachPayload } from './prompt';

/** Upper bound on the request body, in characters. A full report is well under this. */
export const MAX_PAYLOAD_CHARS = 8_192;

/** Subject findings are capped at 3 and at most one session finding is sent. */
const MAX_FINDINGS = 4;

/** Longest session the payload accepts. Larger counts are rejected as implausible. */
const MAX_ROLLS = 100_000;

/** Longest label. Labels are short names such as "7", "Across" or "H4". */
const MAX_LABEL_LENGTH = 20;

/** Largest |z| the payload accepts. Real values are far smaller. */
const MAX_ABS_Z = 100;

const SUBJECT_KINDS: readonly string[] = ['number', 'group', 'hard-way'];
const DIRECTIONS: readonly string[] = ['above', 'below'];

type Obj = Record<string, unknown>;
type OkPayload = Extract<CoachPayload, { status: 'ok' }>;

function isObject(value: unknown): value is Obj {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

const isCount = (value: unknown, max: number): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) <= max;

/**
 * Checks a client-sent payload and rebuilds it from known fields only. Anything unexpected is
 * rejected or dropped, so only well-formed findings reach the model. Returns null when invalid.
 */
export function parseCoachPayload(input: unknown): CoachPayload | null {
  if (!isObject(input)) return null;

  if (input.status === 'insufficient-rolls') {
    if (!isCount(input.rollCount, MAX_ROLLS) || input.rollCount >= MIN_ROLLS) return null;
    if (input.minRolls !== MIN_ROLLS) return null;
    return { status: 'insufficient-rolls', rollCount: input.rollCount, minRolls: MIN_ROLLS };
  }

  if (input.status !== 'ok') return null;
  if (!isCount(input.rollCount, MAX_ROLLS) || input.rollCount < MIN_ROLLS) return null;
  const rollCount = input.rollCount;

  if (!Array.isArray(input.findings) || input.findings.length > MAX_FINDINGS) return null;

  const findings: OkPayload['findings'] = [];
  let sessionCount = 0;
  for (const raw of input.findings) {
    const parsed =
      isObject(raw) && raw.kind === 'session' ? parseSession(raw, rollCount) : parseSubject(raw, rollCount);
    if (!parsed) return null;
    if (parsed.kind === 'session') sessionCount++;
    findings.push(parsed);
  }
  if (sessionCount > 1) return null;

  return { status: 'ok', rollCount, findings };
}

function parseSubject(raw: unknown, rollCount: number) {
  if (!isObject(raw)) return null;
  if (typeof raw.kind !== 'string' || !SUBJECT_KINDS.includes(raw.kind)) return null;
  if (typeof raw.label !== 'string' || raw.label.length === 0 || raw.label.length > MAX_LABEL_LENGTH) return null;
  if (typeof raw.direction !== 'string' || !DIRECTIONS.includes(raw.direction)) return null;
  if (!isCount(raw.observed, rollCount)) return null;
  if (!isFiniteNumber(raw.expected) || raw.expected < 0 || raw.expected > rollCount) return null;
  if (!isFiniteNumber(raw.z) || Math.abs(raw.z) > MAX_ABS_Z) return null;

  return {
    kind: raw.kind as 'number' | 'group' | 'hard-way',
    label: raw.label,
    direction: raw.direction as 'above' | 'below',
    observed: raw.observed as number,
    expected: raw.expected,
    z: raw.z,
  };
}

function parseSession(raw: Obj, rollCount: number) {
  if (!isCount(raw.sevenCount, rollCount)) return null;
  const srr = parseRatio(raw.srr);
  const bsr = parseRatio(raw.bsr);
  if (srr === undefined || bsr === undefined) return null;
  if (srr === null && bsr === null) return null;
  return { kind: 'session' as const, srr, bsr, sevenCount: raw.sevenCount as number };
}

/** undefined when malformed, null when absent, otherwise the ratio. */
function parseRatio(raw: unknown) {
  if (raw === null) return null;
  if (!isObject(raw)) return undefined;
  const observed = raw.observed;
  if (observed !== null && (!isFiniteNumber(observed) || observed < 0)) return undefined;
  if (!isFiniteNumber(raw.expected) || raw.expected <= 0) return undefined;
  if (typeof raw.direction !== 'string' || !DIRECTIONS.includes(raw.direction)) return undefined;
  return {
    observed: observed as number | null,
    expected: raw.expected,
    direction: raw.direction as 'above' | 'below',
  };
}
