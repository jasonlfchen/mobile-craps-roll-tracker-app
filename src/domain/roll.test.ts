import { BONETRACKER_ROLLS, BONETRACKER_DICE_SET } from './__fixtures__/bonetracker-rolls';
import { analyzeRoll } from './roll';

describe('analyzeRoll against the BoneTracker sheet', () => {
  test.each(BONETRACKER_ROLLS.map((row, i) => [i + 1, row] as const))(
    'roll %i matches the sheet',
    (_roll, { roll, expected }) => {
      expect(analyzeRoll(BONETRACKER_DICE_SET, roll)).toEqual(expected);
    },
  );
});

// Dice set used below: top 4, facing you 5. On-axis faces for each die are 4, 5, 3, 2.
// Off-axis faces are 1 and 6.
const set = BONETRACKER_DICE_SET;

describe('analyzeRoll zones', () => {
  test('onAxis when both dice land on axis', () => {
    expect(analyzeRoll(set, { leftDie: 4, rightDie: 5 }).zone).toBe('onAxis');
  });
  test('leftOff when only the left die is off axis', () => {
    expect(analyzeRoll(set, { leftDie: 1, rightDie: 5 }).zone).toBe('leftOff');
  });
  test('rightOff when only the right die is off axis', () => {
    expect(analyzeRoll(set, { leftDie: 4, rightDie: 1 }).zone).toBe('rightOff');
  });
  test('bothOff when both dice are off axis', () => {
    expect(analyzeRoll(set, { leftDie: 1, rightDie: 6 }).zone).toBe('bothOff');
  });
});

describe('analyzeRoll pitch', () => {
  test('P when the right die shows the primary face', () => {
    // Left 4 is index 0 on the left die, so the primary face is the right die's top (4).
    expect(analyzeRoll(set, { leftDie: 4, rightDie: 4 }).pitch).toBe('P');
  });
  test('S when the right die is on axis but not the primary face', () => {
    expect(analyzeRoll(set, { leftDie: 4, rightDie: 5 }).pitch).toBe('S');
  });
  test('X when the right die is off axis', () => {
    expect(analyzeRoll(set, { leftDie: 4, rightDie: 1 }).pitch).toBe('X');
  });
  test('null when the left die is off axis', () => {
    expect(analyzeRoll(set, { leftDie: 1, rightDie: 4 }).pitch).toBeNull();
  });
});

describe('analyzeRoll doublePitch', () => {
  test('true when the right die shows the opposite of the primary face', () => {
    // Primary face is 4, its opposite is 3.
    expect(analyzeRoll(set, { leftDie: 4, rightDie: 3 })).toMatchObject({ pitch: 'S', doublePitch: true });
  });
  test('false for an ordinary single pitch', () => {
    expect(analyzeRoll(set, { leftDie: 4, rightDie: 5 }).doublePitch).toBe(false);
  });
  test('false when the left die is off axis', () => {
    expect(analyzeRoll(set, { leftDie: 1, rightDie: 3 }).doublePitch).toBe(false);
  });
});

describe('analyzeRoll hardWay and total', () => {
  test.each([1, 2, 3, 4, 5, 6] as const)('%i-%i is a hard way for %i', (face) => {
    const result = analyzeRoll(set, { leftDie: face, rightDie: face });
    expect(result.hardWay).toBe(face * 2);
    expect(result.total).toBe(face * 2);
  });

  test('a non-double has no hard way', () => {
    expect(analyzeRoll(set, { leftDie: 2, rightDie: 5 })).toMatchObject({ total: 7, hardWay: null });
  });
});
