import { formatDollars, formatSignedDollars } from './money';

describe('formatDollars', () => {
  test('formats whole dollars with a thousands separator', () => {
    expect(formatDollars(515)).toBe('$515');
    expect(formatDollars(1500)).toBe('$1,500');
  });

  test('puts the minus before the dollar sign', () => {
    expect(formatDollars(-15)).toBe('-$15');
  });

  test('rounds to whole dollars', () => {
    expect(formatDollars(499.6)).toBe('$500');
  });
});

describe('formatSignedDollars', () => {
  test('shows a plus for a gain, a minus for a loss, and no sign for zero', () => {
    expect(formatSignedDollars(30)).toBe('+$30');
    expect(formatSignedDollars(-15)).toBe('-$15');
    expect(formatSignedDollars(0)).toBe('$0');
  });
});
