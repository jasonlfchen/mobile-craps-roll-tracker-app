/**
 * Calibration of the strategy-ideas judge: a person scores a sample of saved runs blind, and their
 * scores are compared with the judge's. Pure functions only; test/eval/calibrate-ideas.eval.ts reads
 * and writes the files. The comparison itself is the recap's (eval-calibration.ts), given this rubric.
 */
import { mulberry32 } from '@/domain/bets/random';

import type { CalibrationRubric } from './eval-calibration';
import {
  IDEAS_ANCHORS,
  IDEAS_RUBRIC,
  isIdeasWrongClaim,
  weightedIdeasScore,
  type IdeasRubricId,
  type IdeasScores,
} from './ideas-judge';

/** Usefulness is partly taste, so a gap there is reported, not adjudicated. */
export const IDEAS_CALIBRATION_RUBRIC: CalibrationRubric<IdeasRubricId> = {
  ids: IDEAS_RUBRIC.map((d) => d.id),
  weighted: weightedIdeasScore,
  secondLook: ['accuracy', 'faithfulness', 'honesty'],
};

export type ShownIdea = { name: string; bets: string; rationale: string };

/** One saved run, as the ideas eval writes it. `judge` is null when no idea passed the app's checks. */
export type SavedIdeasRun = {
  fixture: string;
  index: number;
  ideas: ShownIdea[];
  judge: { scores: IdeasScores } | null;
};

export type IdeasSampleItem = {
  id: string;
  fixture: string;
  index: number;
  ideas: ShownIdea[];
  judgeScores: IdeasScores;
};

export const IDEAS_SAMPLE_SIZE = 30;
/** Runs with accuracy 3 in the sample at most: the judge's borderline calls. */
export const MAX_BORDERLINE = 12;

function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Up to `count` runs, taken from each roll log in turn, so no log dominates the sample. */
function spread(pool: readonly SavedIdeasRun[], count: number, rng: () => number): SavedIdeasRun[] {
  const byFixture = new Map<string, SavedIdeasRun[]>();
  for (const run of shuffle(pool, rng)) byFixture.set(run.fixture, [...(byFixture.get(run.fixture) ?? []), run]);
  const queues = shuffle([...byFixture.keys()].sort(), rng).map((f) => byFixture.get(f)!);
  const out: SavedIdeasRun[] = [];
  while (out.length < count && queues.some((q) => q.length > 0)) {
    for (const queue of queues) {
      if (out.length >= count) break;
      const next = queue.shift();
      if (next) out.push(next);
    }
  }
  return out;
}

/**
 * The sample: every judged run the judge failed (accuracy or honesty at 2 or lower), up to
 * MAX_BORDERLINE runs with accuracy 3, then 4s and 5s, each part spread across the roll logs. Seeded,
 * so the same results and seed give the same sheet. Ids run i01 to iNN in shuffled order, so the
 * position says nothing about the score or the log.
 */
export function pickIdeasSample(runs: readonly SavedIdeasRun[], seed = 1, size = IDEAS_SAMPLE_SIZE): IdeasSampleItem[] {
  const judged = runs.filter((r) => r.judge !== null && r.ideas.length > 0);
  if (judged.length < size) throw new Error(`need ${size} judged runs, found ${judged.length}`);
  const rng = mulberry32(seed);
  const failed = judged.filter((r) => isIdeasWrongClaim(r.judge!.scores));
  const passed = judged.filter((r) => !isIdeasWrongClaim(r.judge!.scores));
  const borderline = passed.filter((r) => r.judge!.scores.accuracy === 3);
  const higher = passed.filter((r) => r.judge!.scores.accuracy > 3);

  const picked = failed.slice(0, size);
  picked.push(...spread(borderline, Math.min(MAX_BORDERLINE, size - picked.length), rng));
  picked.push(...spread(higher, size - picked.length, rng));
  // Too few 4s and 5s: fill from the borderline runs left over.
  if (picked.length < size)
    picked.push(
      ...spread(
        borderline.filter((r) => !picked.includes(r)),
        size - picked.length,
        rng,
      ),
    );

  return shuffle(picked, rng).map((run, i) => ({
    id: `i${String(i + 1).padStart(2, '0')}`,
    fixture: run.fixture,
    index: run.index,
    ideas: run.ideas,
    judgeScores: run.judge!.scores,
  }));
}

/**
 * Neutral names for the roll logs, so the sheet never shows a fixture name: "A", "B", ... in sorted
 * fixture order.
 */
export function statsLetters(fixtures: readonly string[]): Map<string, string> {
  return new Map([...new Set(fixtures)].sort().map((f, i) => [f, String.fromCharCode(65 + i)]));
}

/** A run's ideas as the person and the judge both see them: name, Bets line and rationale. */
export function ideasText(ideas: readonly ShownIdea[]): string {
  return ideas
    .map((idea, i) => [`Idea ${i + 1}: ${idea.name}`, `Bets: ${idea.bets}`, `Rationale: ${idea.rationale}`].join('\n'))
    .join('\n\n');
}

/**
 * The scoring sheet. It shows the anchors, each roll log's stats once, and each run's ideas. It never
 * shows the judge's scores or reasons, the fixture names, or held-out results.
 */
export function buildIdeasSheet(
  items: readonly IdeasSampleItem[],
  statsByFixture: Readonly<Record<string, string>>,
): string {
  const letters = statsLetters(items.map((i) => i.fixture));
  const anchors = IDEAS_RUBRIC.map((d) => `- **${d.id}** (${d.label}, weight ${d.weight}). ${IDEAS_ANCHORS[d.id]}`);
  const stats = [...letters].flatMap(([fixture, letter]) => {
    const text = statsByFixture[fixture];
    if (text === undefined) throw new Error(`no stats for fixture "${fixture}"`);
    return [`### Stats ${letter}`, '', '```json', text, '```', ''];
  });
  const runs = items.flatMap((item) => [
    `### ${item.id} (Stats ${letters.get(item.fixture)})`,
    '',
    '```text',
    ideasText(item.ideas),
    '```',
    '',
  ]);
  return [
    '# Strategy ideas scoring sheet',
    '',
    'Each run below has 1 to 3 ideas, written from the stats it names. Score the run from 1 to 5 on each dimension, using the anchors. As the judge does, score the weakest idea: a run is only as good as its worst idea.',
    'Check every number in a rationale against the stats: is it there, and does the rationale give it the meaning it has?',
    'Write one row per run in `human-scores.csv`.',
    '',
    '## Anchors',
    '',
    ...anchors,
    '',
    '## Stats',
    '',
    ...stats,
    '## Runs',
    '',
    ...runs,
  ].join('\n');
}

export type FailAgreement = {
  n: number;
  bothFail: number;
  bothPass: number;
  /** The judge failed a run the person passed: a stricter judge. */
  judgeFailsPersonPasses: number;
  /** The judge passed a run the person failed: the eval would have let a wrong claim through. */
  judgePassesPersonFails: number;
  agreement: number;
};

/** The eval's own fail rule (accuracy or honesty at 2 or lower), applied to both raters. */
export function failAgreement(
  human: ReadonlyMap<string, IdeasScores>,
  judge: ReadonlyMap<string, IdeasScores>,
): FailAgreement {
  const ids = [...human.keys()].filter((id) => judge.has(id));
  if (ids.length === 0) throw new Error('no ids in common');
  const pairs = ids.map((id) => [isIdeasWrongClaim(human.get(id)!), isIdeasWrongClaim(judge.get(id)!)] as const);
  const bothFail = pairs.filter(([h, j]) => h && j).length;
  const bothPass = pairs.filter(([h, j]) => !h && !j).length;
  return {
    n: ids.length,
    bothFail,
    bothPass,
    judgeFailsPersonPasses: pairs.filter(([h, j]) => !h && j).length,
    judgePassesPersonFails: pairs.filter(([h, j]) => h && !j).length,
    agreement: (bothFail + bothPass) / ids.length,
  };
}
