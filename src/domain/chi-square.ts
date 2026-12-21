/**
 * Chi-squared goodness-of-fit test: are observed counts consistent with the expected probabilities?
 * The p-value is the upper tail of the chi-squared distribution, computed from the regularized
 * incomplete gamma function so no statistics library is needed.
 */

/** Upper regularized incomplete gamma Q(a, x), by series below a + 1 and a continued fraction above. */
function gammaQ(a: number, x: number): number {
  if (x <= 0) return 1;
  if (x < a + 1) {
    let term = 1 / a;
    let sum = term;
    for (let n = 1; n < 10000; n++) {
      term *= x / (a + n);
      sum += term;
      if (Math.abs(term) < Math.abs(sum) * 1e-15) break;
    }
    return 1 - sum * Math.exp(-x + a * Math.log(x) - lgamma(a));
  }
  // Lentz's method for the continued fraction.
  const tiny = 1e-300;
  let b = x + 1 - a;
  let c = 1 / tiny;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 10000; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < tiny) d = tiny;
    c = b + an / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < 1e-15) break;
  }
  return Math.exp(-x + a * Math.log(x) - lgamma(a)) * h;
}

/** ln Γ(z) for z > 0 (Lanczos approximation, accurate to well under 1e-10 here). */
function lgamma(z: number): number {
  const g = 7;
  const coef = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61503916999385, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lgamma(1 - z);
  const x = z - 1;
  let sum = coef[0];
  for (let i = 1; i < g + 2; i++) sum += coef[i] / (x + i);
  const t = x + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(sum);
}

/** P(X >= statistic) for a chi-squared variable with `df` degrees of freedom. */
export function chiSquaredSurvival(statistic: number, df: number): number {
  if (df <= 0) throw new Error('degrees of freedom must be positive');
  return gammaQ(df / 2, statistic / 2);
}

export type ChiSquaredResult = { statistic: number; df: number; p: number };

/**
 * Tests observed counts against expected probabilities. Each expected count is the total times
 * its probability. The probabilities must sum to 1, and df is the number of cells minus 1.
 */
export function chiSquaredTest(observed: readonly number[], probabilities: readonly number[]): ChiSquaredResult {
  if (observed.length !== probabilities.length) throw new Error('one probability per observed cell');
  if (observed.length < 2) throw new Error('need at least two cells');
  const total = observed.reduce((sum, o) => sum + o, 0);
  const probSum = probabilities.reduce((sum, p) => sum + p, 0);
  if (Math.abs(probSum - 1) > 1e-9) throw new Error('probabilities must sum to 1');
  let statistic = 0;
  observed.forEach((o, i) => {
    const expected = total * probabilities[i];
    if (expected <= 0) throw new Error('every cell needs a positive expected count');
    statistic += (o - expected) ** 2 / expected;
  });
  const df = observed.length - 1;
  return { statistic, df, p: chiSquaredSurvival(statistic, df) };
}
