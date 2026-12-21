import { type Face, isFace, opposite } from './dice';

/** What the user reads off a die: the face on top and the face toward them. */
export type DieOrientation = { top: Face; front: Face };

export type DiceSet = { leftDie: DieOrientation; rightDie: DieOrientation };

/** All six faces of a die, derived from its orientation. */
export type DieFaces = {
  top: Face;
  front: Face;
  bottom: Face;
  back: Face;
  left: Face;
  right: Face;
};

/**
 * Left-face lookup from the BoneTracker "Roll Data" sheet (B43:C66).
 * Key is `${top}${front}`; value is the face on the die's left side.
 * Copied from the sheet so results match it exactly.
 */
const LEFT_FACE_BY_TOP_FRONT: Readonly<Record<string, Face>> = {
  '32': 1,
  '24': 1,
  '45': 1,
  '53': 1,
  '36': 2,
  '64': 2,
  '41': 2,
  '13': 2,
  '62': 3,
  '21': 3,
  '15': 3,
  '56': 3,
  '12': 4,
  '26': 4,
  '65': 4,
  '51': 4,
  '63': 5,
  '31': 5,
  '14': 5,
  '46': 5,
  '23': 6,
  '35': 6,
  '54': 6,
  '42': 6,
};

export type OrientationError = 'same-face' | 'opposite-faces' | 'not-a-face';

/** Returns why a top/front pair cannot be a real die orientation, or null if valid. */
export function validateOrientation(top: unknown, front: unknown): OrientationError | null {
  if (!isFace(top) || !isFace(front)) return 'not-a-face';
  if (top === front) return 'same-face';
  if (top + front === 7) return 'opposite-faces';
  return null;
}

export function deriveDieFaces(orientation: DieOrientation): DieFaces {
  const { top, front } = orientation;
  const left = LEFT_FACE_BY_TOP_FRONT[`${top}${front}`];
  if (left === undefined) {
    throw new Error(`Invalid die orientation: top ${top}, front ${front}`);
  }
  return {
    top,
    front,
    bottom: opposite(top),
    back: opposite(front),
    left,
    right: opposite(left),
  };
}
