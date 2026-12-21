import type { PressStyle } from './strategy';

/** Hardways pay in $5 steps at most tables, so a pressed hardway grows in $5 units. */
export const HARDWAY_PRESS_UNIT = 5;

/**
 * The bet after one press. A full press doubles it. A half press adds half, rounded down to the
 * bet's unit and at least one unit, so $30 on the 6 (unit $6) goes to $42 and then $60.
 */
export function pressStep(amount: number, style: PressStyle | undefined, unit: number): number {
  if (style !== 'half') return amount * 2;
  return amount + Math.max(unit, Math.floor(amount / 2 / unit) * unit);
}
