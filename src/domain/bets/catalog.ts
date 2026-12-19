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
    id: 'uptown-press',
    name: 'Uptown press on 6, 8, 9 and 10',
    description:
      'The table minimum on Place 6, 8, 9 and 10, rounded up to exact payouts: about $110 on the board on a $25 table. The first two wins on any of the four double that bet. The third win collects it, and every uptown bet drops back to the base. A 7 before the third win takes the board.',
    bets: [
      { kind: 'place', point: 6, amount: 'minimum', presses: 2, pressScope: 'group' },
      { kind: 'place', point: 8, amount: 'minimum', presses: 2, pressScope: 'group' },
      { kind: 'place', point: 9, amount: 'minimum', presses: 2, pressScope: 'group' },
      { kind: 'place', point: 10, amount: 'minimum', presses: 2, pressScope: 'group' },
    ],
  },
  {
    id: 'power-press-inside',
    name: 'Power press on 5, 6, 8 and 9',
    description:
      'The table minimum on Place 5, 6, 8 and 9, each rounded up to an exact payout ($15, $18, $18, $15 on a $15 table). Each win doubles that bet, twice. The third win collects and drops it back to the base, and the cycle starts again. A 7 takes all four down.',
    bets: [
      { kind: 'place', point: 5, amount: 'minimum', presses: 2 },
      { kind: 'place', point: 6, amount: 'minimum', presses: 2 },
      { kind: 'place', point: 8, amount: 'minimum', presses: 2 },
      { kind: 'place', point: 9, amount: 'minimum', presses: 2 },
    ],
  },
];

export function findStrategy(id: string): Strategy | undefined {
  return CATALOG.find((strategy) => strategy.id === id);
}
