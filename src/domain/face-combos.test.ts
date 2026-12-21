import type { Face } from './dice';
import { FACE_COMBOS, faceComboCounts, faceComboKey, orderedFaceComboCounts } from './face-combos';

const roll = (leftDie: Face, rightDie: Face) => ({ leftDie, rightDie });

describe('FACE_COMBOS', () => {
  test('has 21 outcomes: six doubles and fifteen mixed pairs', () => {
    expect(FACE_COMBOS).toHaveLength(21);
    expect(FACE_COMBOS.filter((o) => o.low === o.high)).toHaveLength(6);
    expect(FACE_COMBOS.filter((o) => o.low !== o.high)).toHaveLength(15);
  });

  test('doubles are 1/36 each and mixed pairs 2/36, so the outcomes sum to 1', () => {
    for (const outcome of FACE_COMBOS) {
      expect(outcome.probability).toBeCloseTo(outcome.low === outcome.high ? 1 / 36 : 2 / 36, 12);
    }
    const sum = FACE_COMBOS.reduce((total, o) => total + o.probability, 0);
    expect(sum).toBeCloseTo(1, 12);
  });
});

describe('faceComboKey', () => {
  test('is the same whichever die shows which face', () => {
    expect(faceComboKey(6, 4)).toBe('4-6');
    expect(faceComboKey(4, 6)).toBe('4-6');
    expect(faceComboKey(3, 3)).toBe('3-3');
  });
});

describe('faceComboCounts', () => {
  test('counts a left-6 right-4 roll and a left-4 right-6 roll together', () => {
    const counts = faceComboCounts([roll(6, 4), roll(4, 6), roll(1, 1)]);
    const index = FACE_COMBOS.findIndex((o) => o.key === '4-6');
    expect(counts[index]).toBe(2);
    expect(counts.reduce((a, b) => a + b, 0)).toBe(3);
  });

  test('the counts add up to the number of rolls', () => {
    const rolls = [roll(1, 2), roll(2, 1), roll(5, 5), roll(3, 6)];
    expect(faceComboCounts(rolls).reduce((a, b) => a + b, 0)).toBe(rolls.length);
  });
});

describe('orderedFaceComboCounts', () => {
  test('keeps left and right apart: 6-4 and 4-6 are different cells', () => {
    const counts = orderedFaceComboCounts([roll(6, 4), roll(4, 6)]);
    expect(counts).toHaveLength(36);
    expect(counts[5 * 6 + 3]).toBe(1);
    expect(counts[3 * 6 + 5]).toBe(1);
  });
});
