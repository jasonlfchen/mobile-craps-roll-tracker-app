import { BONETRACKER_LEFT_FACE_TABLE } from './__fixtures__/bonetracker-rolls';
import { type DieOrientation, deriveDieFaces, validateOrientation } from './dice-set';

describe('deriveDieFaces against the BoneTracker lookup table', () => {
  const entries = Object.entries(BONETRACKER_LEFT_FACE_TABLE);

  test('the table covers all 24 valid top/front orientations', () => {
    expect(entries).toHaveLength(24);
  });

  test.each(entries)('top/front %s gives left face %s', (key, left) => {
    const orientation: DieOrientation = { top: Number(key[0]) as 1, front: Number(key[1]) as 1 };
    const faces = deriveDieFaces(orientation);
    expect(faces.left).toBe(left);
  });

  test.each(entries)('top/front %s has opposite faces that sum to 7', (key) => {
    const faces = deriveDieFaces({ top: Number(key[0]) as 1, front: Number(key[1]) as 1 });
    expect(faces.top + faces.bottom).toBe(7);
    expect(faces.front + faces.back).toBe(7);
    expect(faces.left + faces.right).toBe(7);
  });

  test('returns all six distinct faces', () => {
    const faces = deriveDieFaces({ top: 4, front: 5 });
    expect(new Set([faces.top, faces.bottom, faces.front, faces.back, faces.left, faces.right]).size).toBe(6);
  });

  test('throws for an orientation that is not in the table', () => {
    // 1 and 6 are opposite faces, so this is not a real die orientation.
    expect(() => deriveDieFaces({ top: 1, front: 6 })).toThrow('Invalid die orientation');
    expect(() => deriveDieFaces({ top: 2, front: 2 })).toThrow('Invalid die orientation');
  });
});

describe('validateOrientation', () => {
  test('returns null for a valid pair', () => {
    expect(validateOrientation(4, 5)).toBeNull();
  });
  test('returns same-face when top and front match', () => {
    expect(validateOrientation(3, 3)).toBe('same-face');
  });
  test('returns opposite-faces when the pair sums to 7', () => {
    expect(validateOrientation(1, 6)).toBe('opposite-faces');
  });
  test('returns not-a-face for values outside 1 to 6', () => {
    expect(validateOrientation(0, 4)).toBe('not-a-face');
    expect(validateOrientation(4, 7)).toBe('not-a-face');
    expect(validateOrientation('4', 5)).toBe('not-a-face');
    expect(validateOrientation(4.5, 2)).toBe('not-a-face');
  });
});
