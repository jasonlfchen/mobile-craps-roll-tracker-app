import { forSeeds, randomFacedRolls, toRollInputs } from '@/testUtils/random-sessions';

import { findNotableRolls, MIN_ROLLS } from './findings';
import { BANNED_PHRASES, buildFindingsMessage } from './prompt';

// The same biased profiles as the findings properties, including the cold-seven one.
const PROFILES = [
  undefined,
  [1, 1, 1, 1, 1, 1.5],
  [1.6, 1, 1, 1, 1, 1],
  [1, 1, 1.4, 1, 1, 1],
  [1, 1.3, 1, 1, 1.3, 1],
  [1, 1, 1, 1, 1, 3],
];

const message = (seed: number) => {
  const size = MIN_ROLLS + ((seed * 53) % 1464);
  const rolls = toRollInputs(randomFacedRolls(seed, size, PROFILES[seed % PROFILES.length]));
  return buildFindingsMessage(findNotableRolls(rolls));
};

/** Decimal places in a JSON number as written, for example 6.83 has 2. */
const places = (text: string): number => (text.split('.')[1] ?? '').length;

describe('buildFindingsMessage properties', () => {
  test('the message never contains a phrase the narration is banned from', () => {
    forSeeds(200, (seed) => {
      const text = message(seed).toLowerCase();
      for (const phrase of BANNED_PHRASES) {
        expect(text).not.toContain(phrase.toLowerCase());
      }
    });
  });

  test('every number is rounded to the precision the payload uses', () => {
    // Session ratios to 2 places, subject expected and z to 1, dice p to 4. Whole counts have none.
    forSeeds(200, (seed) => {
      const json = JSON.parse(message(seed)) as Record<string, unknown>;
      const session = json.session as
        { srr: { observed: number | null; expected: number }; bsr: { observed: number | null } } | undefined;
      if (session) {
        for (const ratio of [session.srr.observed, session.bsr.observed]) {
          if (ratio != null) expect(places(String(ratio))).toBeLessThanOrEqual(2);
        }
      }
      for (const f of (json.findings as { expected: number; z: number }[] | undefined) ?? []) {
        expect(places(String(f.expected))).toBeLessThanOrEqual(1);
        expect(places(String(f.z))).toBeLessThanOrEqual(1);
      }
      const dice = json.dice as { p: number } | undefined;
      if (dice) expect(places(String(dice.p))).toBeLessThanOrEqual(4);
    });
  });
});
