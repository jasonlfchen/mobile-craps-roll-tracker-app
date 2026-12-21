import { MIN_ROLLS } from './findings';
import type { CoachPayload, PayloadDice } from './prompt';

/** Upper bound on the request body, in characters. A full report is well under this. */
export const MAX_PAYLOAD_CHARS = 8_192;

/** Subject findings are capped at 3. The session ratios are sent separately, in `session`. */
const MAX_FINDINGS = 3;

/** Longest session the payload accepts. Larger counts are rejected as implausible. */
const MAX_ROLLS = 100_000;

/** Longest label. Labels are short names such as "7", "Across" or "H4". */
const MAX_LABEL_LENGTH = 20;

/** Largest |z| the payload accepts. Real values are far smaller. */
const MAX_ABS_Z = 100;

const SUBJECT_KINDS: readonly string[] = ['number', 'group', 'hard-way'];
const DIRECTIONS: readonly string[] = ['above', 'below'];
const STATUSES: readonly string[] = ['above', 'below', 'on-par'];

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

  const session = parseSession(input.session, rollCount);
  if (!session) return null;

  if (!Array.isArray(input.findings) || input.findings.length > MAX_FINDINGS) return null;
  const findings: OkPayload['findings'] = [];
  for (const raw of input.findings) {
    // A session entry in `findings` is rejected: the ratios belong in `session`.
    const parsed = parseSubject(raw, rollCount);
    if (!parsed) return null;
    findings.push(parsed);
  }

  // The dice entry is optional. A client that does not send it, such as an older build, is still accepted.
  if (input.dice !== undefined) {
    const dice = parseDice(input.dice);
    if (!dice) return null;
    return { status: 'ok', rollCount, session, findings, dice };
  }

  return { status: 'ok', rollCount, session, findings };
}

/** The dice entry: a p-value and a label that is influence or possible. Any reading the client sends is dropped. */
function parseDice(raw: unknown): PayloadDice | null {
  if (!isObject(raw)) return null;
  if (!isFiniteNumber(raw.p) || raw.p < 0 || raw.p > 1) return null;
  if (raw.label !== 'influence' && raw.label !== 'possible') return null;
  return { p: raw.p, label: raw.label };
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

/** The session ratios. Both are required, on par or not. Returns null when malformed. */
function parseSession(raw: unknown, rollCount: number) {
  if (!isObject(raw)) return null;
  if (!isCount(raw.sevenCount, rollCount)) return null;
  const srr = parseRatio(raw.srr);
  const bsr = parseRatio(raw.bsr);
  if (!srr || !bsr) return null;
  return { sevenCount: raw.sevenCount as number, srr, bsr };
}

/** The ratio with its status, or null when malformed. `observed` is null before the first seven. */
function parseRatio(raw: unknown) {
  if (!isObject(raw)) return null;
  const observed = raw.observed;
  if (observed !== null && (!isFiniteNumber(observed) || observed < 0)) return null;
  if (!isFiniteNumber(raw.expected) || raw.expected <= 0) return null;
  if (typeof raw.status !== 'string' || !STATUSES.includes(raw.status)) return null;
  return {
    observed: observed as number | null,
    expected: raw.expected,
    status: raw.status as 'above' | 'below' | 'on-par',
  };
}
