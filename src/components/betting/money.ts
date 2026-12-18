/** Whole dollars, as the engine rounds: "$515", or "-$15" for a loss. */
export function formatDollars(amount: number): string {
  const whole = Math.round(amount);
  const sign = whole < 0 ? '-' : '';
  return `${sign}$${Math.abs(whole).toLocaleString('en-US')}`;
}

/** A net figure with its sign: "+$30", "-$15", or "$0". */
export function formatSignedDollars(amount: number): string {
  const whole = Math.round(amount);
  if (whole === 0) return '$0';
  return whole > 0 ? `+${formatDollars(whole)}` : formatDollars(whole);
}
