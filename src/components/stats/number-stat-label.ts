import type { NumberStat } from '@/domain/number-stats';

/**
 * Spoken label for one row of the number distribution table. It starts with a stable
 * "Number N," so tests can match the prefix (the comma stops "Number 1" matching "Number 10").
 * Signs are spelled out so a screen reader doesn't read "-7.7" as a dash.
 */
export function numberStatLabel(stat: NumberStat): string {
  const status = stat.status === 'above' ? 'above range' : stat.status === 'below' ? 'below range' : 'within range';
  return [
    `Number ${stat.total}`,
    `tossed ${stat.tossed}`,
    `probable ${stat.probable.toFixed(1)}`,
    `difference ${signedWords(stat.difference)}`,
    `range ${stat.low.toFixed(1)} to ${stat.high.toFixed(1)}`,
    status,
  ].join(', ');
}

/** Label for the totals row, for example "Total, 142 rolls tossed, 142 probable". */
export function totalsLabel(rollCount: number): string {
  const rolls = rollCount === 1 ? '1 roll' : `${rollCount} rolls`;
  return `Total, ${rolls} tossed, ${rollCount} probable`;
}

/** "plus 2.3" or "minus 7.7", rounded to one decimal as shown on screen. Zero reads as "plus". */
function signedWords(value: number): string {
  const magnitude = Math.abs(value).toFixed(1);
  const negative = value < 0 && magnitude !== '0.0';
  return `${negative ? 'minus' : 'plus'} ${magnitude}`;
}
