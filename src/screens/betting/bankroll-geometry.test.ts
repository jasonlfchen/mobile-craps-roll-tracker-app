import { buildBankrollGeometry } from './bankroll-geometry';

describe('buildBankrollGeometry', () => {
  // A 300-wide, 200-high box. The plot runs from x 40 to 288 and from y 10 to 176.
  const box = { width: 300, height: 200 };

  test('the first point is at the left edge and the last at the right', () => {
    const geometry = buildBankrollGeometry([500, 520, 510], box.width, box.height);
    expect(geometry.d.startsWith('M40.0 ')).toBe(true);
    expect(geometry.last.x).toBeCloseTo(288);
  });

  test('the y-axis covers zero and the starting bankroll', () => {
    const geometry = buildBankrollGeometry([500, 480], box.width, box.height);
    const values = geometry.yTicks.map((tick) => tick.value);
    expect(values[0]).toBeLessThanOrEqual(0);
    expect(values[values.length - 1]).toBeGreaterThanOrEqual(500);
  });

  test('a higher bankroll is drawn higher (smaller y)', () => {
    const geometry = buildBankrollGeometry([500, 600, 400], box.width, box.height);
    const [start, up, down] = geometry.d.split('L').map((part) => Number(part.trim().split(' ')[1]));
    expect(up).toBeLessThan(start);
    expect(down).toBeGreaterThan(start);
  });

  test('the starting bankroll line sits at the start value', () => {
    const flat = buildBankrollGeometry([500, 500], box.width, box.height);
    expect(flat.startY).toBeCloseTo(flat.last.y);
  });

  test('a single starting point with no rolls is drawn without dividing by zero', () => {
    const geometry = buildBankrollGeometry([500], box.width, box.height);
    expect(Number.isFinite(geometry.last.x)).toBe(true);
    expect(Number.isFinite(geometry.last.y)).toBe(true);
  });
});
