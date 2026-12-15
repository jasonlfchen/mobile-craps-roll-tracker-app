import { formatPercent, formatSignedPercent } from './percent-format';

describe('formatPercent', () => {
  test('shows a fraction as a percentage with one decimal by default', () => {
    expect(formatPercent(0.61971830985915488)).toBe('62.0%');
    expect(formatPercent(2 / 3)).toBe('66.7%');
  });

  test('can show two decimals, as the sheet shows 2.78% for a hard way', () => {
    expect(formatPercent(1 / 36, 2)).toBe('2.78%');
  });

  test('shows zero and one hundred percent', () => {
    expect(formatPercent(0)).toBe('0.0%');
    expect(formatPercent(1)).toBe('100.0%');
  });

  test('shows a dash when there is no value', () => {
    expect(formatPercent(null)).toBe('—');
  });
});

describe('formatSignedPercent', () => {
  test('puts a plus sign on a positive difference and a minus sign on a negative one', () => {
    expect(formatSignedPercent(0.030516431924882625)).toBe('+3.1%');
    expect(formatSignedPercent(-0.04694835680751186)).toBe('-4.7%');
  });

  test('a difference that rounds to zero is never shown as negative', () => {
    expect(formatSignedPercent(-0.0001)).toBe('+0.0%');
    expect(formatSignedPercent(0)).toBe('+0.0%');
  });

  test('shows a dash when there is no value', () => {
    expect(formatSignedPercent(null)).toBe('—');
  });
});
