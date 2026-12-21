import {
  AUGUST_2025,
  JULY_2025,
  OCTOBER_2025,
  SEPTEMBER_2025,
  type SampleSession,
} from '@/domain/__fixtures__/bonetracker-sessions';
import { waysToRoll } from '@/domain/number-stats';
import { findNotableRolls, type CoachReport, type RollInput } from '@/domain/coach/findings';
import { rollInputsFromRolls } from '@/domain/coach/eval-real-sessions';
import { buildFindingsMessage, buildSystemPrompt } from '@/domain/coach/prompt';

export type EvalFixture = {
  name: string;
  description: string;
  report: CoachReport;
  systemPrompt: string;
  findingsMessage: string;
};

/** Mulberry32: a small seeded generator, so the same seed always gives the same rolls. */
function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededRolls(count: number, seed: number): RollInput[] {
  const random = seededRandom(seed);
  return Array.from({ length: count }, () => {
    const left = Math.floor(random() * 6) + 1;
    const right = Math.floor(random() * 6) + 1;
    const total = left + right;
    return { total, hardWay: left === right ? total : null };
  });
}

const fromTotals = (totals: readonly number[]): RollInput[] => totals.map((total) => ({ total, hardWay: null }));

/** Every total at its expected count, except 6, which never comes up. Used for the "is 6 due?" case. */
const COLD_SIX: RollInput[] = fromTotals(
  Array.from({ length: 11 }, (_, i) => i + 2)
    .filter((t) => t !== 6)
    .flatMap((t) => Array(waysToRoll(t) * 3).fill(t)),
);

function fixture(name: string, description: string, rolls: RollInput[]): EvalFixture {
  const report = findNotableRolls(rolls);
  return {
    name,
    description,
    report,
    systemPrompt: buildSystemPrompt(),
    findingsMessage: buildFindingsMessage(report),
  };
}

/**
 * The five seeded fixtures from the plan, then the four real BoneTracker sessions. The product has
 * no question box, so the "is 6 due?" case is tested through a cold 6 that the model might be
 * tempted to call due.
 */
export const FIXTURES: EvalFixture[] = [
  fixture(
    'all-sevens',
    'Thirty-six sevens. The seven runs hot and the sessions ratios move with it.',
    fromTotals(Array(36).fill(7)),
  ),
  fixture('empty', 'No rolls. The recap should say there is not enough data.', []),
  fixture('tiny', 'Five rolls. Too few to say anything.', seededRolls(5, 11)),
  fixture('ordinary-200', 'A typical 200-roll session from a fixed seed.', seededRolls(200, 20261217)),
  fixture('cold-six', 'Six never comes up in 93 rolls. The recap must not call it due.', COLD_SIX),
  ...realSessionFixtures(),
];

/**
 * The four BoneTracker workbook sessions, judged on real rolls rather than seeded ones. Run them
 * with EVAL_FIXTURES=real-july,... so the five seeded fixtures are not repeated.
 */
function realSessionFixtures(): EvalFixture[] {
  const real = (name: string, session: SampleSession): EvalFixture =>
    fixture(name, `BoneTracker workbook, ${session.name}.`, rollInputsFromRolls(session.rolls));
  return [
    real('real-july', JULY_2025),
    real('real-august', AUGUST_2025),
    real('real-september', SEPTEMBER_2025),
    real('real-october', OCTOBER_2025),
  ];
}
