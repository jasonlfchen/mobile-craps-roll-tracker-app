import type { Face } from './dice';
import { opposite } from './dice';
import { type DieFaces, type DiceSet, deriveDieFaces } from './dice-set';

/** One roll: the face showing on the left die and on the right die. */
export type Roll = { leftDie: Face; rightDie: Face };

/**
 * Where a die landed relative to the dice set.
 * - onAxis: both dice landed on their top/front/bottom/back faces
 * - leftOff / rightOff: exactly one die landed on its left/right side
 * - bothOff: both dice landed on their left/right sides
 */
export type AxisZone = 'onAxis' | 'leftOff' | 'rightOff' | 'bothOff';

/**
 * Pitch classification of the left die's on-axis result (sheet column L):
 * - P: primary face hit (right die shows the mirrored face)
 * - S: single-pitch hit (right die on-axis, not primary)
 * - X: right die off-axis
 * - null: left die off-axis (sheet shows #N/A)
 */
export type Pitch = 'P' | 'S' | 'X' | null;

export type RollAnalysis = {
  total: number;
  zone: AxisZone;
  pitch: Pitch;
  doublePitch: boolean;
  /** The hard-way number (e.g. 8 for 4-4), or null when the dice differ. */
  hardWay: number | null;
};

export function analyzeRoll(set: DiceSet, roll: Roll): RollAnalysis {
  const left = deriveDieFaces(set.leftDie);
  const right = deriveDieFaces(set.rightDie);
  const leftOnAxis = onAxisFaces(left);
  const rightOnAxis = onAxisFaces(right);

  const leftIsOff = !leftOnAxis.includes(roll.leftDie);
  const rightIsOff = !rightOnAxis.includes(roll.rightDie);

  let pitch: Pitch = null;
  let doublePitch = false;
  if (!leftIsOff) {
    const matchIndex = leftOnAxis.indexOf(roll.leftDie);
    const primaryFace = rightOnAxis[matchIndex];
    doublePitch = roll.rightDie === opposite(primaryFace);
    if (roll.rightDie === primaryFace) pitch = 'P';
    else if (!rightIsOff) pitch = 'S';
    else pitch = 'X';
  }

  const total = roll.leftDie + roll.rightDie;
  return {
    total,
    zone: zoneOf(leftIsOff, rightIsOff),
    pitch,
    doublePitch,
    hardWay: roll.leftDie === roll.rightDie ? total : null,
  };
}

function onAxisFaces(die: DieFaces): Face[] {
  return [die.top, die.front, die.bottom, die.back];
}

function zoneOf(leftIsOff: boolean, rightIsOff: boolean): AxisZone {
  if (leftIsOff && rightIsOff) return 'bothOff';
  if (leftIsOff) return 'leftOff';
  if (rightIsOff) return 'rightOff';
  return 'onAxis';
}
