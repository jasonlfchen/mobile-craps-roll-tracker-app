import { houseEdge } from '../../bets/edge';
import { fairRolls } from './__fixtures__/dice';
import { buildEdgeTable } from './edge-table';
import { evaluateIdeas, mostProfitableId, parseIdeasResponse, type EvaluatedIdea } from './ideas-client';
import { replayBoth } from './replay';

const place6 = {
  id: 'place-6',
  name: 'Place 6',
  description: 'Place 6 while a point is on.',
  bets: [{ kind: 'place', point: 6, amount: 'minimum', when: 'pointOn' }],
};

describe('parseIdeasResponse', () => {
  test('re-parses each strategy and counts the ones it drops', () => {
    const result = parseIdeasResponse(
      200,
      {
        ideas: [
          { strategy: place6, rationale: 'Your rolls showed fewer 7s.' },
          { strategy: { ...place6, bets: [{ kind: 'place', point: 7, amount: 15 }] }, rationale: 'Bad bet.' },
          { strategy: place6, rationale: '' },
        ],
        rejected: [{ index: 3, reason: 'x' }],
      },
      15,
    );
    expect(result).toMatchObject({ ok: true, rejectedCount: 3 });
    if (result.ok) expect(result.ideas.map((i) => i.strategy.id)).toEqual(['place-6']);
  });

  test('maps error codes to fixed messages, and unknown ones to a generic message', () => {
    expect(parseIdeasResponse(429, { error: 'rate-limited' }, 15)).toEqual({
      ok: false,
      message: 'Too many requests. Try again in a minute.',
    });
    expect(parseIdeasResponse(500, { error: 'toString' }, 15)).toEqual({
      ok: false,
      message: 'Strategy ideas are not available right now.',
    });
    expect(parseIdeasResponse(200, null, 15)).toMatchObject({ ok: false });
    expect(parseIdeasResponse(200, { ideas: [], rejected: [] }, 15)).toEqual({
      ok: false,
      message: 'No ideas came back. Try again.',
    });
  });
});

describe('evaluateIdeas', () => {
  test('plays each idea on both halves and on fair dice, under the table’s bar', () => {
    const rolls = fairRolls(9, 720);
    const table = buildEdgeTable(rolls, { tableMinimum: 15 });
    if (table.status !== 'ok') throw new Error('expected a table');
    const parsed = parseIdeasResponse(200, { ideas: [{ strategy: place6, rationale: 'r' }] }, 15);
    if (!parsed.ok) throw new Error('expected ideas');

    const [idea] = evaluateIdeas(parsed.ideas, rolls, table, 15);
    const row = table.rows.find((r) => r.id === 'place-6')!;
    // The same strategy as the table's Place 6 row gives the same halves.
    expect(idea.firstHalf).toEqual(row.firstHalf);
    expect(idea.heldOut).toEqual(row.heldOut);
    expect(idea.verdict).toBe(row.verdict);
    expect(idea.fairHouseEdge).toBeCloseTo(houseEdge('place6'), 12);
  });

  test('replays each idea on a bankroll and orders ideas by held-out profit', () => {
    const rolls = fairRolls(4, 720);
    const table = buildEdgeTable(rolls, { tableMinimum: 25 });
    if (table.status !== 'ok') throw new Error('expected a table');
    const field = { ...place6, id: 'field', name: 'Field', bets: [{ kind: 'field', amount: 'minimum' }] };
    const parsed = parseIdeasResponse(
      200,
      {
        ideas: [
          { strategy: place6, rationale: 'r' },
          { strategy: field, rationale: 'r' },
        ],
      },
      25,
    );
    if (!parsed.ok) throw new Error('expected ideas');

    const ideas = evaluateIdeas(parsed.ideas, rolls, table, 25);
    for (const idea of ideas) {
      expect(idea.replay).toEqual(replayBoth(idea.strategy, rolls, table.splitAt, 25));
    }
    expect(ideas[0].replay.heldOut.profit).toBeGreaterThanOrEqual(ideas[1].replay.heldOut.profit);
  });
});

describe('mostProfitableId', () => {
  const idea = (id: string, heldOutProfit: number) =>
    ({
      strategy: { id },
      replay: { heldOut: { profit: heldOutProfit } },
    }) as unknown as EvaluatedIdea;

  test('picks the idea that made the most on the held-out rolls', () => {
    expect(mostProfitableId([idea('a', 40), idea('b', 310), idea('c', -90)])).toBe('b');
  });

  test('picks none when no idea made money on the held-out rolls', () => {
    expect(mostProfitableId([idea('a', 0), idea('b', -25)])).toBeNull();
    expect(mostProfitableId([])).toBeNull();
  });
});
