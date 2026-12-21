/**
 * Reference data taken from the BoneTracker 5.6.0 workbook
 *
 * Sources in the workbook:
 * - Dice set: "Roll Data" D7:E10 (top, facing, bottom, back for each die)
 * - Rolls: "Roll Data" G4:R145 (roll #, left, right, total, on-axis, pitch, double pitch,
 *   left-off, right-off, both-off, hard way)
 * - Left-face lookup: "Roll Data" B43:C66
 * - Stats: "TossStats" (SRR F21, BSR D25/D15) and "Roll Data" W1:X2
 *
 * Sheet encodings translated here: `#N/A` pitch -> null, double pitch 1/0 -> true/false,
 * off-axis columns hold the total (so > 0 means off-axis), hard way "NNH" -> NN.
 */
import type { Roll, RollAnalysis } from '@/domain/roll';
import type { DiceSet } from '@/domain/dice-set';
import type { RollStats } from '@/domain/stats';

export const BONETRACKER_DICE_SET: DiceSet = {
  leftDie: { top: 4, front: 5 },
  rightDie: { top: 4, front: 5 },
};

export const BONETRACKER_ROLLS: readonly { roll: Roll; expected: RollAnalysis }[] = [
  {
    roll: { leftDie: 5, rightDie: 6 },
    expected: { total: 11, zone: 'rightOff', pitch: 'X', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 5, rightDie: 4 },
    expected: { total: 9, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 3, rightDie: 2 },
    expected: { total: 5, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 1, rightDie: 1 },
    expected: { total: 2, zone: 'bothOff', pitch: null, doublePitch: false, hardWay: 2 },
  },
  {
    roll: { leftDie: 3, rightDie: 2 },
    expected: { total: 5, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 3, rightDie: 4 },
    expected: { total: 7, zone: 'onAxis', pitch: 'S', doublePitch: true, hardWay: null },
  },
  {
    roll: { leftDie: 2, rightDie: 4 },
    expected: { total: 6, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 5, rightDie: 5 },
    expected: { total: 10, zone: 'onAxis', pitch: 'P', doublePitch: false, hardWay: 10 },
  },
  {
    roll: { leftDie: 5, rightDie: 3 },
    expected: { total: 8, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 2, rightDie: 3 },
    expected: { total: 5, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 3, rightDie: 2 },
    expected: { total: 5, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 3, rightDie: 1 },
    expected: { total: 4, zone: 'rightOff', pitch: 'X', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 2, rightDie: 4 },
    expected: { total: 6, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 4, rightDie: 1 },
    expected: { total: 5, zone: 'rightOff', pitch: 'X', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 1, rightDie: 3 },
    expected: { total: 4, zone: 'leftOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 5, rightDie: 1 },
    expected: { total: 6, zone: 'rightOff', pitch: 'X', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 4, rightDie: 3 },
    expected: { total: 7, zone: 'onAxis', pitch: 'S', doublePitch: true, hardWay: null },
  },
  {
    roll: { leftDie: 5, rightDie: 6 },
    expected: { total: 11, zone: 'rightOff', pitch: 'X', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 4, rightDie: 4 },
    expected: { total: 8, zone: 'onAxis', pitch: 'P', doublePitch: false, hardWay: 8 },
  },
  {
    roll: { leftDie: 6, rightDie: 5 },
    expected: { total: 11, zone: 'leftOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 3, rightDie: 3 },
    expected: { total: 6, zone: 'onAxis', pitch: 'P', doublePitch: false, hardWay: 6 },
  },
  {
    roll: { leftDie: 4, rightDie: 3 },
    expected: { total: 7, zone: 'onAxis', pitch: 'S', doublePitch: true, hardWay: null },
  },
  {
    roll: { leftDie: 2, rightDie: 5 },
    expected: { total: 7, zone: 'onAxis', pitch: 'S', doublePitch: true, hardWay: null },
  },
  {
    roll: { leftDie: 2, rightDie: 4 },
    expected: { total: 6, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 2, rightDie: 2 },
    expected: { total: 4, zone: 'onAxis', pitch: 'P', doublePitch: false, hardWay: 4 },
  },
  {
    roll: { leftDie: 5, rightDie: 4 },
    expected: { total: 9, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 3, rightDie: 4 },
    expected: { total: 7, zone: 'onAxis', pitch: 'S', doublePitch: true, hardWay: null },
  },
  {
    roll: { leftDie: 3, rightDie: 6 },
    expected: { total: 9, zone: 'rightOff', pitch: 'X', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 6, rightDie: 2 },
    expected: { total: 8, zone: 'leftOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 1, rightDie: 1 },
    expected: { total: 2, zone: 'bothOff', pitch: null, doublePitch: false, hardWay: 2 },
  },
  {
    roll: { leftDie: 4, rightDie: 2 },
    expected: { total: 6, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 5, rightDie: 5 },
    expected: { total: 10, zone: 'onAxis', pitch: 'P', doublePitch: false, hardWay: 10 },
  },
  {
    roll: { leftDie: 3, rightDie: 2 },
    expected: { total: 5, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 2, rightDie: 1 },
    expected: { total: 3, zone: 'rightOff', pitch: 'X', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 4, rightDie: 5 },
    expected: { total: 9, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 6, rightDie: 2 },
    expected: { total: 8, zone: 'leftOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 2, rightDie: 3 },
    expected: { total: 5, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 6, rightDie: 5 },
    expected: { total: 11, zone: 'leftOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 5, rightDie: 3 },
    expected: { total: 8, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 4, rightDie: 3 },
    expected: { total: 7, zone: 'onAxis', pitch: 'S', doublePitch: true, hardWay: null },
  },
  {
    roll: { leftDie: 6, rightDie: 5 },
    expected: { total: 11, zone: 'leftOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 4, rightDie: 3 },
    expected: { total: 7, zone: 'onAxis', pitch: 'S', doublePitch: true, hardWay: null },
  },
  {
    roll: { leftDie: 5, rightDie: 5 },
    expected: { total: 10, zone: 'onAxis', pitch: 'P', doublePitch: false, hardWay: 10 },
  },
  {
    roll: { leftDie: 4, rightDie: 4 },
    expected: { total: 8, zone: 'onAxis', pitch: 'P', doublePitch: false, hardWay: 8 },
  },
  {
    roll: { leftDie: 1, rightDie: 2 },
    expected: { total: 3, zone: 'leftOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 1, rightDie: 3 },
    expected: { total: 4, zone: 'leftOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 2, rightDie: 5 },
    expected: { total: 7, zone: 'onAxis', pitch: 'S', doublePitch: true, hardWay: null },
  },
  {
    roll: { leftDie: 6, rightDie: 1 },
    expected: { total: 7, zone: 'bothOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 2, rightDie: 1 },
    expected: { total: 3, zone: 'rightOff', pitch: 'X', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 4, rightDie: 2 },
    expected: { total: 6, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 6, rightDie: 1 },
    expected: { total: 7, zone: 'bothOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 2, rightDie: 1 },
    expected: { total: 3, zone: 'rightOff', pitch: 'X', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 3, rightDie: 6 },
    expected: { total: 9, zone: 'rightOff', pitch: 'X', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 5, rightDie: 5 },
    expected: { total: 10, zone: 'onAxis', pitch: 'P', doublePitch: false, hardWay: 10 },
  },
  {
    roll: { leftDie: 2, rightDie: 2 },
    expected: { total: 4, zone: 'onAxis', pitch: 'P', doublePitch: false, hardWay: 4 },
  },
  {
    roll: { leftDie: 4, rightDie: 2 },
    expected: { total: 6, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 1, rightDie: 4 },
    expected: { total: 5, zone: 'leftOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 4, rightDie: 2 },
    expected: { total: 6, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 6, rightDie: 1 },
    expected: { total: 7, zone: 'bothOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 5, rightDie: 3 },
    expected: { total: 8, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 2, rightDie: 2 },
    expected: { total: 4, zone: 'onAxis', pitch: 'P', doublePitch: false, hardWay: 4 },
  },
  {
    roll: { leftDie: 3, rightDie: 3 },
    expected: { total: 6, zone: 'onAxis', pitch: 'P', doublePitch: false, hardWay: 6 },
  },
  {
    roll: { leftDie: 4, rightDie: 2 },
    expected: { total: 6, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 6, rightDie: 1 },
    expected: { total: 7, zone: 'bothOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 6, rightDie: 5 },
    expected: { total: 11, zone: 'leftOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 4, rightDie: 2 },
    expected: { total: 6, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 1, rightDie: 5 },
    expected: { total: 6, zone: 'leftOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 2, rightDie: 3 },
    expected: { total: 5, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 1, rightDie: 5 },
    expected: { total: 6, zone: 'leftOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 2, rightDie: 6 },
    expected: { total: 8, zone: 'rightOff', pitch: 'X', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 6, rightDie: 3 },
    expected: { total: 9, zone: 'leftOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 3, rightDie: 6 },
    expected: { total: 9, zone: 'rightOff', pitch: 'X', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 1, rightDie: 2 },
    expected: { total: 3, zone: 'leftOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 6, rightDie: 1 },
    expected: { total: 7, zone: 'bothOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 4, rightDie: 6 },
    expected: { total: 10, zone: 'rightOff', pitch: 'X', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 2, rightDie: 5 },
    expected: { total: 7, zone: 'onAxis', pitch: 'S', doublePitch: true, hardWay: null },
  },
  {
    roll: { leftDie: 1, rightDie: 6 },
    expected: { total: 7, zone: 'bothOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 6, rightDie: 6 },
    expected: { total: 12, zone: 'bothOff', pitch: null, doublePitch: false, hardWay: 12 },
  },
  {
    roll: { leftDie: 4, rightDie: 1 },
    expected: { total: 5, zone: 'rightOff', pitch: 'X', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 2, rightDie: 1 },
    expected: { total: 3, zone: 'rightOff', pitch: 'X', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 6, rightDie: 3 },
    expected: { total: 9, zone: 'leftOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 1, rightDie: 2 },
    expected: { total: 3, zone: 'leftOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 4, rightDie: 6 },
    expected: { total: 10, zone: 'rightOff', pitch: 'X', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 2, rightDie: 3 },
    expected: { total: 5, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 2, rightDie: 1 },
    expected: { total: 3, zone: 'rightOff', pitch: 'X', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 4, rightDie: 4 },
    expected: { total: 8, zone: 'onAxis', pitch: 'P', doublePitch: false, hardWay: 8 },
  },
  {
    roll: { leftDie: 2, rightDie: 1 },
    expected: { total: 3, zone: 'rightOff', pitch: 'X', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 3, rightDie: 3 },
    expected: { total: 6, zone: 'onAxis', pitch: 'P', doublePitch: false, hardWay: 6 },
  },
  {
    roll: { leftDie: 5, rightDie: 1 },
    expected: { total: 6, zone: 'rightOff', pitch: 'X', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 4, rightDie: 5 },
    expected: { total: 9, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 6, rightDie: 3 },
    expected: { total: 9, zone: 'leftOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 6, rightDie: 1 },
    expected: { total: 7, zone: 'bothOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 2, rightDie: 4 },
    expected: { total: 6, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 3, rightDie: 5 },
    expected: { total: 8, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 1, rightDie: 1 },
    expected: { total: 2, zone: 'bothOff', pitch: null, doublePitch: false, hardWay: 2 },
  },
  {
    roll: { leftDie: 4, rightDie: 5 },
    expected: { total: 9, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 3, rightDie: 3 },
    expected: { total: 6, zone: 'onAxis', pitch: 'P', doublePitch: false, hardWay: 6 },
  },
  {
    roll: { leftDie: 3, rightDie: 2 },
    expected: { total: 5, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 1, rightDie: 6 },
    expected: { total: 7, zone: 'bothOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 5, rightDie: 6 },
    expected: { total: 11, zone: 'rightOff', pitch: 'X', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 3, rightDie: 4 },
    expected: { total: 7, zone: 'onAxis', pitch: 'S', doublePitch: true, hardWay: null },
  },
  {
    roll: { leftDie: 6, rightDie: 1 },
    expected: { total: 7, zone: 'bothOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 4, rightDie: 6 },
    expected: { total: 10, zone: 'rightOff', pitch: 'X', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 2, rightDie: 5 },
    expected: { total: 7, zone: 'onAxis', pitch: 'S', doublePitch: true, hardWay: null },
  },
  {
    roll: { leftDie: 3, rightDie: 3 },
    expected: { total: 6, zone: 'onAxis', pitch: 'P', doublePitch: false, hardWay: 6 },
  },
  {
    roll: { leftDie: 1, rightDie: 1 },
    expected: { total: 2, zone: 'bothOff', pitch: null, doublePitch: false, hardWay: 2 },
  },
  {
    roll: { leftDie: 5, rightDie: 2 },
    expected: { total: 7, zone: 'onAxis', pitch: 'S', doublePitch: true, hardWay: null },
  },
  {
    roll: { leftDie: 6, rightDie: 4 },
    expected: { total: 10, zone: 'leftOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 2, rightDie: 4 },
    expected: { total: 6, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 1, rightDie: 3 },
    expected: { total: 4, zone: 'leftOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 1, rightDie: 5 },
    expected: { total: 6, zone: 'leftOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 3, rightDie: 4 },
    expected: { total: 7, zone: 'onAxis', pitch: 'S', doublePitch: true, hardWay: null },
  },
  {
    roll: { leftDie: 6, rightDie: 5 },
    expected: { total: 11, zone: 'leftOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 2, rightDie: 4 },
    expected: { total: 6, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 5, rightDie: 1 },
    expected: { total: 6, zone: 'rightOff', pitch: 'X', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 6, rightDie: 5 },
    expected: { total: 11, zone: 'leftOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 4, rightDie: 5 },
    expected: { total: 9, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 1, rightDie: 3 },
    expected: { total: 4, zone: 'leftOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 3, rightDie: 1 },
    expected: { total: 4, zone: 'rightOff', pitch: 'X', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 6, rightDie: 1 },
    expected: { total: 7, zone: 'bothOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 5, rightDie: 1 },
    expected: { total: 6, zone: 'rightOff', pitch: 'X', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 3, rightDie: 4 },
    expected: { total: 7, zone: 'onAxis', pitch: 'S', doublePitch: true, hardWay: null },
  },
  {
    roll: { leftDie: 2, rightDie: 4 },
    expected: { total: 6, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 3, rightDie: 5 },
    expected: { total: 8, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 5, rightDie: 3 },
    expected: { total: 8, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 1, rightDie: 5 },
    expected: { total: 6, zone: 'leftOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 1, rightDie: 2 },
    expected: { total: 3, zone: 'leftOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 5, rightDie: 2 },
    expected: { total: 7, zone: 'onAxis', pitch: 'S', doublePitch: true, hardWay: null },
  },
  {
    roll: { leftDie: 1, rightDie: 3 },
    expected: { total: 4, zone: 'leftOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 2, rightDie: 3 },
    expected: { total: 5, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 4, rightDie: 2 },
    expected: { total: 6, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 5, rightDie: 4 },
    expected: { total: 9, zone: 'onAxis', pitch: 'S', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 6, rightDie: 4 },
    expected: { total: 10, zone: 'leftOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 3, rightDie: 1 },
    expected: { total: 4, zone: 'rightOff', pitch: 'X', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 3, rightDie: 1 },
    expected: { total: 4, zone: 'rightOff', pitch: 'X', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 4, rightDie: 3 },
    expected: { total: 7, zone: 'onAxis', pitch: 'S', doublePitch: true, hardWay: null },
  },
  {
    roll: { leftDie: 2, rightDie: 1 },
    expected: { total: 3, zone: 'rightOff', pitch: 'X', doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 6, rightDie: 6 },
    expected: { total: 12, zone: 'bothOff', pitch: null, doublePitch: false, hardWay: 12 },
  },
  {
    roll: { leftDie: 1, rightDie: 3 },
    expected: { total: 4, zone: 'leftOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 6, rightDie: 3 },
    expected: { total: 9, zone: 'leftOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 6, rightDie: 5 },
    expected: { total: 11, zone: 'leftOff', pitch: null, doublePitch: false, hardWay: null },
  },
  {
    roll: { leftDie: 5, rightDie: 6 },
    expected: { total: 11, zone: 'rightOff', pitch: 'X', doublePitch: false, hardWay: null },
  },
];

/** Expected totals for the same 142 rolls, in order. */
export const BONETRACKER_TOTALS: readonly number[] = [
  11, 9, 5, 2, 5, 7, 6, 10, 8, 5, 5, 4, 6, 5, 4, 6, 7, 11, 8, 11, 6, 7, 7, 6, 4, 9, 7, 9, 8, 2, 6, 10, 5, 3, 9, 8, 5,
  11, 8, 7, 11, 7, 10, 8, 3, 4, 7, 7, 3, 6, 7, 3, 9, 10, 4, 6, 5, 6, 7, 8, 4, 6, 6, 7, 11, 6, 6, 5, 6, 8, 9, 9, 3, 7,
  10, 7, 7, 12, 5, 3, 9, 3, 10, 5, 3, 8, 3, 6, 6, 9, 9, 7, 6, 8, 2, 9, 6, 5, 7, 11, 7, 7, 10, 7, 6, 2, 7, 10, 6, 4, 6,
  7, 11, 6, 6, 11, 9, 4, 4, 7, 6, 7, 6, 8, 8, 6, 3, 7, 4, 5, 6, 9, 10, 4, 4, 7, 3, 12, 4, 9, 11, 11,
];

export const BONETRACKER_STATS: RollStats = {
  rollCount: 142,
  sevenCount: 26,
  boxCount: 88,
  srr: 5.461538461538462,
  bsr: 3.3846153846153846,
};

/** Left-face lookup keyed by `${top}${front}`, from "Roll Data" B43:C66. */
export const BONETRACKER_LEFT_FACE_TABLE: Readonly<Record<string, number>> = {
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
