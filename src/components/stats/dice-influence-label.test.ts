import { diceInfluence, MIN_INFLUENCE_ROLLS } from '@/domain/dice-influence';
import { JULY_2025 } from '@/domain/__fixtures__/bonetracker-sessions';

import { influenceCellLabel, influenceHeadline, influenceLabelText } from './dice-influence-label';

const julyRolls = JULY_2025.rolls.map(([leftDie, rightDie]) => ({ leftDie, rightDie }));

describe('influenceLabelText', () => {
  test('names each label in words', () => {
    expect(influenceLabelText('influence')).toBe('Influence signal');
    expect(influenceLabelText('possible')).toBe('Possible influence');
    expect(influenceLabelText('random')).toBe('Consistent with random');
  });
});

describe('influenceHeadline', () => {
  test('says how many rolls are needed when the session is too short', () => {
    expect(influenceHeadline(diceInfluence(julyRolls.slice(0, 120)))).toBe(
      `Needs ${MIN_INFLUENCE_ROLLS} rolls. This session has 120.`,
    );
  });

  test('gives the p-value to three places and the label, for July', () => {
    expect(influenceHeadline(diceInfluence(julyRolls))).toBe('p = 0.044, influence signal');
  });
});

describe('influenceCellLabel', () => {
  test('reads the pair as words, without a side', () => {
    expect(influenceCellLabel({ key: '4-6', observed: 27, expected: 41 })).toBe('4 and 6, tossed 27, expected 41.0');
  });
});
