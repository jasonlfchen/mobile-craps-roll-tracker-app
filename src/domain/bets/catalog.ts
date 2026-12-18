import type { Strategy } from './strategy';

/**
 * Named strategies the coach can evaluate. Each is written as the JSON a model would produce, so
 * the same validator checks both. Every one has a negative expectation on the table: the catalog
 * exists to compare them, not to recommend them.
 */
export const CATALOG: readonly Strategy[] = [
  {
    id: 'pass-max-odds',
    name: 'Pass line with max odds',
    description: 'The table minimum on the Pass line, with the table maximum odds behind the point.',
    bets: [{ kind: 'line', line: 'pass', amount: 'minimum', odds: 'max', progression: 'flat', maxDoublings: 0 }],
  },
  {
    id: 'dont-pass-max-odds',
    name: "Don't pass with max odds",
    description: "The table minimum on Don't Pass, with the table maximum lay odds behind the point.",
    bets: [{ kind: 'line', line: 'dontPass', amount: 'minimum', odds: 'max', progression: 'flat', maxDoublings: 0 }],
  },
  {
    id: 'place-6-8',
    name: 'Place 6 and 8',
    description:
      'Place the 6 and the 8 at the table minimum, rounded up to an exact payout ($18 each on a $15 table). They stay up until a 7 takes them down.',
    bets: [
      { kind: 'place', point: 6, amount: 'minimum' },
      { kind: 'place', point: 8, amount: 'minimum' },
    ],
  },
  {
    id: 'field-only',
    name: 'Field only',
    description: 'The table minimum on the field every roll ($15 on a $15 table).',
    bets: [{ kind: 'field', amount: 'minimum' }],
  },
  {
    id: 'iron-cross',
    name: 'Iron Cross',
    description:
      'The table minimum on the field, and on Place 5, 6 and 8 rounded up to an exact payout ($15, $18, $18 on a $15 table).',
    bets: [
      { kind: 'field', amount: 'minimum' },
      { kind: 'place', point: 5, amount: 'minimum' },
      { kind: 'place', point: 6, amount: 'minimum' },
      { kind: 'place', point: 8, amount: 'minimum' },
    ],
  },
  {
    id: 'martingale-pass',
    name: 'Martingale on the Pass line',
    description: 'The table minimum on the Pass line, doubled after each loss for up to 6 doublings, no odds.',
    bets: [{ kind: 'line', line: 'pass', amount: 'minimum', odds: 'none', progression: 'martingale', maxDoublings: 6 }],
  },
];

export function findStrategy(id: string): Strategy | undefined {
  return CATALOG.find((strategy) => strategy.id === id);
}
