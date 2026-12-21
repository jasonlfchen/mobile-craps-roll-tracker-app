import type { SimRoll } from '@/domain/bets/simulate';
import {
  AUGUST_2025,
  JULY_2025,
  OCTOBER_2025,
  SEPTEMBER_2025,
  type SampleSession,
} from '@/domain/__fixtures__/bonetracker-sessions';
import { fairRolls, fewerSevens } from '@/domain/coach/edge/__fixtures__/dice';
import { EDGE_TABLE_MINIMUM } from '@/domain/coach/edge/config';
import { buildEdgeTable, type EdgeTable } from '@/domain/coach/edge/edge-table';
import { buildIdeasPayload, type IdeasPayload } from '@/domain/coach/edge/ideas-payload';
import { formatIdeasPayload } from '@/domain/coach/edge/ideas-prompt';
import { buildPressVariants } from '@/domain/coach/edge/press-variants';

/** One roll log, prepared exactly as the Dice Coach screen prepares it before asking for ideas. */
export type IdeasFixture = {
  name: string;
  rolls: SimRoll[];
  table: Extract<EdgeTable, { status: 'ok' }>;
  payload: IdeasPayload;
  payloadText: string;
};

function fixture(name: string, rolls: SimRoll[]): IdeasFixture {
  const table = buildEdgeTable(rolls, { tableMinimum: EDGE_TABLE_MINIMUM });
  if (table.status !== 'ok') throw new Error(`fixture ${name} has too few rolls for the edge table`);
  const press = buildPressVariants(rolls, EDGE_TABLE_MINIMUM);
  const payload = buildIdeasPayload(rolls.slice(0, table.splitAt), table, EDGE_TABLE_MINIMUM, press);
  return { name, rolls, table, payload, payloadText: formatIdeasPayload(payload) };
}

const fromSession = (session: SampleSession): SimRoll[] =>
  session.rolls.map(([a, b]) => ({ total: a + b, faces: [a, b], double: a === b }));

/** The four BoneTracker sessions (738 to 1,479 rolls), then seeded fair dice and dice with fewer 7s. */
export const IDEAS_FIXTURES: IdeasFixture[] = [
  fixture('real-july', fromSession(JULY_2025)),
  fixture('real-august', fromSession(AUGUST_2025)),
  fixture('real-september', fromSession(SEPTEMBER_2025)),
  fixture('real-october', fromSession(OCTOBER_2025)),
  fixture('fair-800', fairRolls(41, 800)),
  fixture('fewer-sevens-800', fewerSevens(42, 800, 0.3)),
];
