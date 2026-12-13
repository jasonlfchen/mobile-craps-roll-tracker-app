import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';

import { Sparkline } from './sparkline';

// Mirrors a Stats card on a 360dp Android phone: 296dp of usable width.
const NARROW = 296;
const WIDE = 411;
const HEIGHT = 96;
const LABEL = 'Sparkline of running SRR';
const VALUES = [null, 4, 5, 6, 5.5, 6.2];

/** The chart's container View, which is the node that receives layout events. */
function chartContainer(renderer: Root) {
  const [node] = renderer.container.queryAll((n) => n.props.accessibilityLabel === LABEL);
  if (!node) throw new Error('Sparkline container not rendered');
  return node;
}

/** Reports a width to the chart's container, as the native layout pass would. */
async function layOut(renderer: Root, width: number) {
  await act(async () => {
    chartContainer(renderer).props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width, height: HEIGHT } } });
  });
}

/** Every x coordinate drawn in the chart's path, parsed from the SVG path data. */
function drawnXs(renderer: Root): number[] {
  const [path] = renderer.container.queryAll((n) => typeof n.props.d === 'string');
  if (!path) return [];
  return [...(path.props.d as string).matchAll(/[ML]([\d.]+),/g)].map((m) => Number(m[1]));
}

async function renderChart(): Promise<Root> {
  const renderer = createRoot();
  await act(async () => {
    renderer.render(<Sparkline values={VALUES} height={HEIGHT} />);
  });
  return renderer;
}

describe('Sparkline fills its parent instead of a fixed width', () => {
  test('draws no line until the parent reports a width', async () => {
    const renderer = await renderChart();
    expect(drawnXs(renderer)).toEqual([]);
  });

  test('on a narrow card, every drawn point stays inside the card width', async () => {
    const renderer = await renderChart();
    await layOut(renderer, NARROW);

    const xs = drawnXs(renderer);
    expect(xs.length).toBeGreaterThan(0);
    for (const x of xs) {
      expect(x).toBeLessThanOrEqual(NARROW);
    }
  });

  test('redraws to the new width when the layout changes, such as a rotation to a wider phone', async () => {
    const renderer = await renderChart();
    await layOut(renderer, NARROW);
    await layOut(renderer, WIDE);

    const xs = drawnXs(renderer);
    expect(Math.max(...xs)).toBeGreaterThan(NARROW - 6);
    expect(Math.max(...xs)).toBeLessThanOrEqual(WIDE);
  });
});
