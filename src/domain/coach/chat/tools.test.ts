import { mulberry32, rollTotals } from '../../bets/random';
import { CATALOG } from '../../bets/catalog';
import { parseStrategy } from '../../bets/strategy';
import { runTool, STRATEGY_EXAMPLE, STRATEGY_FORMAT, TOOL_DEFINITIONS, type ToolContext } from './tools';

const sessionOf = (count: number, seed = 9): ToolContext => ({
  rolls: rollTotals(mulberry32(seed), count).map((total) => ({ total, hardWay: null })),
  tableMinimum: 15,
});
const empty: ToolContext = { rolls: [], tableMinimum: 15 };

describe('list_strategies', () => {
  test('returns the catalog ids and descriptions', () => {
    const result = runTool('list_strategies', {}, empty);
    expect(result.ok).toBe(true);
    if (result.ok) expect((result.data as { id: string }[]).map((s) => s.id)).toEqual(CATALOG.map((s) => s.id));
  });

  test('refuses input it does not take', () => {
    expect(runTool('list_strategies', { x: 1 }, empty).ok).toBe(false);
  });
});

describe('evaluate_strategy', () => {
  test('evaluates a catalog strategy with the fixed sample and bankroll, and says so', () => {
    const result = runTool('evaluate_strategy', { strategy_id: 'field-only', strategy_json: null }, empty);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const data = result.data as Record<string, number | string>;
    expect(data.sessions).toBe(200);
    expect(data.rollsPerSession).toBe(500);
    expect(data.bankroll).toBe(500);
    expect(data.tableMinimum).toBe(15);
    // The field's closed-form edge is 2.78%. A 100,000-roll simulation lands near it.
    expect(Math.abs((data.simulatedHouseEdgePercent as number) - 2.78)).toBeLessThan(1);
  });

  test('gives the same numbers on every call', () => {
    const args = { strategy_id: 'pass-max-odds', strategy_json: null };
    expect(runTool('evaluate_strategy', args, empty)).toEqual(runTool('evaluate_strategy', args, empty));
  });

  test('evaluates a strategy written as JSON', () => {
    const json = JSON.stringify({
      id: 'my-field',
      name: 'My field',
      description: '',
      bets: [{ kind: 'field', amount: 'minimum' }],
    });
    expect(runTool('evaluate_strategy', { strategy_id: null, strategy_json: json }, empty).ok).toBe(true);
  });

  test('needs exactly one of strategy_id or strategy_json', () => {
    expect(runTool('evaluate_strategy', { strategy_id: null, strategy_json: null }, empty).ok).toBe(false);
    expect(runTool('evaluate_strategy', { strategy_id: 'field-only', strategy_json: '{}' }, empty).ok).toBe(false);
  });

  test('reports invalid JSON as an error the model can read', () => {
    const result = runTool('evaluate_strategy', { strategy_id: null, strategy_json: '{not json' }, empty);
    expect(result).toEqual({ ok: false, error: 'strategy_json is not valid JSON' });
  });

  test('refuses a JSON strategy with a line bet below the table minimum', () => {
    const json = JSON.stringify({
      id: 'cheap-pass',
      name: 'Cheap pass',
      description: '',
      bets: [{ kind: 'line', line: 'pass', amount: 10, odds: 'none', progression: 'flat', maxDoublings: 0 }],
    });
    const result = runTool('evaluate_strategy', { strategy_id: null, strategy_json: json }, empty);
    expect(result).toEqual({ ok: false, error: 'a Pass line bet cannot be below the table minimum of $15' });
  });

  test('sizes a catalog line strategy to the table minimum, so it fits any table', () => {
    const result = runTool(
      'evaluate_strategy',
      { strategy_id: 'pass-max-odds', strategy_json: null },
      { rolls: [], tableMinimum: 25 },
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect((result.data as { tableMinimum: number }).tableMinimum).toBe(25);
  });

  test('refuses an unknown catalog id', () => {
    expect(runTool('evaluate_strategy', { strategy_id: 'nope', strategy_json: null }, empty).ok).toBe(false);
  });
});

describe('compare_strategies', () => {
  test('ranks by simulated house edge, lowest first', () => {
    const result = runTool('compare_strategies', { strategy_ids: ['pass-max-odds', 'field-only'] }, empty);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const ranking = (result.data as { ranking: { strategyId: string; simulatedHouseEdgePercent: number }[] }).ranking;
    expect(ranking).toHaveLength(2);
    expect(ranking[0].simulatedHouseEdgePercent).toBeLessThanOrEqual(ranking[1].simulatedHouseEdgePercent);
  });

  test('needs 2 to 4 ids, all in the catalog', () => {
    expect(runTool('compare_strategies', { strategy_ids: ['field-only'] }, empty).ok).toBe(false);
    expect(runTool('compare_strategies', { strategy_ids: ['field-only', 'nope'] }, empty).ok).toBe(false);
    const five = ['field-only', 'place-6-8', 'iron-cross', 'pass-max-odds', 'dont-pass-max-odds'];
    expect(runTool('compare_strategies', { strategy_ids: five }, empty).ok).toBe(false);
  });
});

describe('backtest_on_session', () => {
  test('gives no verdict for a short session', () => {
    const short: ToolContext = {
      rolls: [7, 6, 8, 5, 9].map((total) => ({ total, hardWay: null })),
      tableMinimum: 15,
    };
    const result = runTool('backtest_on_session', { strategy_id: 'field-only', strategy_json: null }, short);
    expect(result.ok).toBe(true);
    if (result.ok) expect((result.data as { verdict: string }).verdict).toBe('insufficient-rolls');
  });

  test('splits a longer session and reports both halves', () => {
    const result = runTool('backtest_on_session', { strategy_id: 'field-only', strategy_json: null }, sessionOf(400));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const data = result.data as { sessionRolls: number; inSample: { rolls: number }; outOfSample: { rolls: number } };
    expect(data.sessionRolls).toBe(400);
    expect(data.inSample.rolls + data.outOfSample.rolls).toBe(400);
  });

  test('backtests a hardway, reading doubles from the hard way of each roll', () => {
    const hard6 = JSON.stringify({
      id: 'hard-6',
      name: 'Hard 6',
      description: '',
      bets: [{ kind: 'hardway', point: 6, amount: 15 }],
    });
    // A 3-3 then a 7: the hard 6 wins 9:1 on the first roll and loses on the second.
    const ctx: ToolContext = {
      rolls: [
        { total: 6, hardWay: 6 },
        { total: 7, hardWay: null },
      ],
      tableMinimum: 15,
    };
    const result = runTool('backtest_on_session', { strategy_id: null, strategy_json: hard6 }, ctx);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const data = result.data as { inSample: { netDollars: number }; outOfSample: { netDollars: number } };
    expect(data.inSample.netDollars).toBe(135);
    expect(data.outOfSample.netDollars).toBe(-15);
  });

  test('explains that a hop on an exact pair cannot be tested without faces', () => {
    const pair = JSON.stringify({
      id: 'hop-2-4',
      name: 'Hop 2-4',
      description: '',
      bets: [{ kind: 'hopPair', faces: [2, 4], amount: 1 }],
    });
    const result = runTool('backtest_on_session', { strategy_id: null, strategy_json: pair }, sessionOf(40));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/needs the dice faces/);
  });
});

describe('session_findings', () => {
  test('reports insufficient rolls for a short session', () => {
    const result = runTool('session_findings', {}, sessionOf(10));
    expect(result.ok).toBe(true);
    if (result.ok) expect((result.data as { status: string }).status).toBe('insufficient-rolls');
  });

  test('reports a result for a session of the minimum size', () => {
    const result = runTool('session_findings', {}, sessionOf(120));
    expect(result.ok).toBe(true);
    if (result.ok) expect((result.data as { status: string }).status).toBe('ok');
  });
});

test('an unknown tool is an error, not a throw', () => {
  expect(runTool('make_money', {}, empty)).toEqual({ ok: false, error: 'unknown tool make_money' });
});

describe('documented strategy format', () => {
  test('the example in the tool description is a valid strategy', () => {
    const parsed = parseStrategy(STRATEGY_EXAMPLE, 15);
    expect(parsed.ok).toBe(true);
  });

  test('the tool description carries the format', () => {
    const tool = TOOL_DEFINITIONS.find((t) => t.name === 'evaluate_strategy');
    const description = (tool?.input_schema as { properties: { strategy_json: { description: string } } }).properties
      .strategy_json.description;
    expect(description).toContain(STRATEGY_FORMAT);
  });

  test('an invented field is refused and the error names the allowed fields', () => {
    const bad = JSON.stringify({
      id: 'bad',
      name: 'Bad',
      description: '',
      bets: [{ kind: 'place', point: 8, number: 8, amount: 'minimum' }],
    });
    const result = runTool(
      'evaluate_strategy',
      { strategy_id: null, strategy_json: bad },
      { rolls: [], tableMinimum: 15 },
    );
    expect(result.ok).toBe(false);
    if (!result.ok)
      expect(result.error).toMatch(
        /unknown field number \(allowed: kind, point, amount, presses, pressScope, pressStyle, regressTo, when\)/,
      );
  });

  test('a wrong kind names the value it got', () => {
    const bad = JSON.stringify({ id: 'bad', name: 'Bad', description: '', bets: [{ kind: 'horn', amount: 5 }] });
    const result = runTool(
      'evaluate_strategy',
      { strategy_id: null, strategy_json: bad },
      { rolls: [], tableMinimum: 15 },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/got "horn"/);
  });
});
