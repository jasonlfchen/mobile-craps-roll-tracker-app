import type { Face } from '@/domain/dice';
import type { RollInput } from '@/domain/coach/findings';

/**
 * The recap's input for one recorded session: each roll's total, and the total again for a double
 * (the hard-way number). Same shape the recap eval's seeded fixtures use, so the real sessions go
 * through the same findings and prompt code.
 */
export function rollInputsFromRolls(rolls: readonly (readonly [number, number])[]): RollInput[] {
  return rolls.map(([left, right]) => ({
    total: left + right,
    hardWay: left === right ? left + right : null,
    leftDie: left as Face,
    rightDie: right as Face,
  }));
}
