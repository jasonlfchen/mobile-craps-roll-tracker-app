import type { Face } from '../dice';
import { FACE_COMBOS, faceComboKey } from '../face-combos';

/** A hop on a total covers either its non-double pairs ('easy') or its double ('hard'). */
export type HopWay = 'easy' | 'hard';

/**
 * The side-agnostic pairs a hop on `total` covers, lowest face first. Built from the dice faces, not
 * from a list of totals, so every total the dice can make is handled the same way. Empty when the
 * total has no pair of that kind (a hard 7, or an easy 2).
 */
export function hopCombos(total: number, way: HopWay): [Face, Face][] {
  return FACE_COMBOS.filter(
    (combo) => combo.low + combo.high === total && (combo.low === combo.high) === (way === 'hard'),
  ).map((combo) => [combo.low, combo.high]);
}

/** Whether a roll's faces are one exact pair, in either order. */
export function matchesPair(faces: readonly [Face, Face], pair: readonly [Face, Face]): boolean {
  return faceComboKey(faces[0], faces[1]) === faceComboKey(pair[0], pair[1]);
}
