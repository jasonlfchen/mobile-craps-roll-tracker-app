import { bonferroniZ, normalQuantile } from './significance';

describe('normalQuantile', () => {
  test('matches known quantiles', () => {
    expect(normalQuantile(0.5)).toBeCloseTo(0, 9);
    expect(normalQuantile(0.95)).toBeCloseTo(1.644854, 5);
    expect(normalQuantile(0.975)).toBeCloseTo(1.959964, 5);
    expect(normalQuantile(0.999)).toBeCloseTo(3.090232, 5);
    expect(normalQuantile(0.01)).toBeCloseTo(-2.326348, 5);
  });

  test('refuses p outside (0, 1)', () => {
    expect(() => normalQuantile(0)).toThrow();
    expect(() => normalQuantile(1)).toThrow();
  });
});

describe('bonferroniZ', () => {
  test('one test at .05 is the one-sided 1.645', () => {
    expect(bonferroniZ(1)).toBeCloseTo(1.644854, 5);
  });

  test('more tests raise the bar', () => {
    expect(bonferroniZ(10)).toBeCloseTo(normalQuantile(1 - 0.005), 9);
    expect(bonferroniZ(100)).toBeGreaterThan(bonferroniZ(10));
  });
});
