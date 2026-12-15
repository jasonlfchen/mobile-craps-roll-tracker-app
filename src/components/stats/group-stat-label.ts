import type { GroupStat } from '@/domain/group-stats';
import type { HardWayStat } from '@/domain/hard-way-stats';

/**
 * Spoken label for one row of the Box Numbers table. It starts with the group name and a
 * comma, such as "Across,", so tests can match the prefix. Signs and percents are spelled out
 * so a screen reader doesn't read "-4.7%" as a dash.
 */
export function groupStatLabel(stat: GroupStat): string {
  return [
    stat.name,
    `tossed ${stat.tossed}`,
    `probable ${stat.probable.toFixed(1)}`,
    stat.percentOfRolls == null ? 'no rolls yet' : `${percentWords(stat.percentOfRolls)} of rolls`,
    `expected ${percentWords(stat.expectedPercent)}`,
    stat.percentDifference == null ? 'no difference yet' : `difference ${signedPercentWords(stat.percentDifference)}`,
    stat.gsr == null ? 'no sevens yet' : `group to seven ratio ${stat.gsr.toFixed(2)}`,
  ].join(', ');
}

/**
 * Spoken label for one row of the Hard Way Numbers table. H4 to H10 read as "Hard way 4" to
 * "Hard way 10", and Aces and Boxcars keep their names.
 */
export function hardWayStatLabel(stat: HardWayStat): string {
  const name = stat.id === 'aces' || stat.id === 'boxcars' ? stat.name : `Hard way ${stat.total}`;
  return [
    name,
    `tossed ${stat.tossed}`,
    stat.percentOfRolls == null ? 'no rolls yet' : `${percentWords(stat.percentOfRolls, 2)} of rolls`,
    `expected ${percentWords(stat.expectedPercent, 2)}`,
  ].join(', ');
}

/** "62.0 percent" for a fraction from 0 to 1. */
function percentWords(fraction: number, digits = 1): string {
  return `${(fraction * 100).toFixed(digits)} percent`;
}

/** "plus 3.1 percent" or "minus 4.7 percent". A difference that rounds to zero reads as "plus". */
function signedPercentWords(fraction: number): string {
  const magnitude = (Math.abs(fraction) * 100).toFixed(1);
  const negative = fraction < 0 && magnitude !== '0.0';
  return `${negative ? 'minus' : 'plus'} ${magnitude} percent`;
}
