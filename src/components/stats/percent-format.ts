/** "62.0%" for a fraction from 0 to 1, or "—" when there is no value (for example, no rolls yet). */
export function formatPercent(fraction: number | null, digits = 1): string {
  return fraction == null ? '—' : `${(fraction * 100).toFixed(digits)}%`;
}

/**
 * "+3.1%" or "-4.7%" for a difference between two shares, or "—" when there is no value.
 * A difference that rounds to zero shows "+0.0%", never "-0.0%".
 */
export function formatSignedPercent(fraction: number | null, digits = 1): string {
  if (fraction == null) return '—';
  const magnitude = (Math.abs(fraction) * 100).toFixed(digits);
  const negative = fraction < 0 && Number(magnitude) !== 0;
  return `${negative ? '-' : '+'}${magnitude}%`;
}
