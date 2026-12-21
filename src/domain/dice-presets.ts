import type { Face } from './dice';
import type { DieOrientation, DiceSet } from './dice-set';

export type DicePreset = {
  id: string;
  /** Short name only, for example "Hardways". The dice are appended by `presetLabel`. */
  name: string;
  diceSet: DiceSet;
};

function die(top: Face, front: Face): DieOrientation {
  return { top, front };
}

function preset(
  id: string,
  name: string,
  leftTop: Face,
  leftFront: Face,
  rightTop: Face,
  rightFront: Face,
): DicePreset {
  return {
    id,
    name,
    diceSet: {
      leftDie: die(leftTop, leftFront),
      rightDie: die(rightTop, rightFront),
    },
  };
}

/** Predefined dice setups. Order here is the order shown in the presets dropdown. */
export const DICE_PRESETS: readonly DicePreset[] = [
  preset('hardways-45', 'Hardways', 4, 5, 4, 5),
  preset('hardways-54', 'Hardways', 5, 4, 5, 4),
  preset('3v-32-36', '3V', 3, 2, 3, 6),
  preset('3v-35-31', '3V', 3, 5, 3, 1),
  preset('2v-23-21', '2V', 2, 3, 2, 1),
  preset('2v-21-24', '2V', 2, 1, 2, 4),
  preset('crossed-6s', 'Crossed 6s', 6, 5, 6, 4),
  preset('straight-6s', 'Straight 6s', 6, 2, 6, 2),
  preset('parallel-6s', 'Parallel 6s', 6, 3, 6, 3),
  preset('all-7', 'All 7', 1, 2, 6, 5),
];

/** Formats a preset as "<name> leftTop/leftFront rightTop/rightFront", e.g. "All 7 1/2 6/5". */
export function presetLabel(p: DicePreset): string {
  const { leftDie, rightDie } = p.diceSet;
  return `${p.name} ${leftDie.top}/${leftDie.front} ${rightDie.top}/${rightDie.front}`;
}

export function findPreset(id: string): DicePreset | undefined {
  return DICE_PRESETS.find((p) => p.id === id);
}
