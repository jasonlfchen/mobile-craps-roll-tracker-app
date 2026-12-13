import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';

import { PROBABLE_SRR, PROBABLE_TOLERANCE } from '@/domain/stats';

import { buildChartGeometry } from './chart-geometry';
import { RunningSrrChart } from './running-srr-chart';
import { runningSrrLabel } from './running-srr-label';

// Mirrors a Stats card on a 360dp Android phone: 296dp of usable width.
const NARROW = 296;
const WIDE = 411;
const HEIGHT = 200;
const VALUES = [null, null, null, null, null, 4, 5, 6, 5.5, 6.2];
const LABEL = runningSrrLabel({ latest: 6.2, rollCount: VALUES.length, probable: PROBABLE_SRR });

async function renderChart(): Promise<Root> {
  const renderer = createRoot();
  await act(async () => {
    renderer.render(<RunningSrrChart values={VALUES} height={HEIGHT} />);
  });
  return renderer;
}

/** Reports a width to the chart's container, as the native layout pass would. */
async function layOut(renderer: Root, width: number) {
  const [container] = renderer.container.queryAll((n) => n.props.accessibilityRole === 'image');
  await act(async () => {
    container.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width, height: HEIGHT } } });
  });
}

/** Every x coordinate drawn in the line, parsed from its path data. */
function lineXs(renderer: Root): number[] {
  const [path] = renderer.container.queryAll((n) => typeof n.props.d === 'string');
  if (!path) return [];
  return [...(path.props.d as string).matchAll(/[ML]([\d.]+),/g)].map((m) => Number(m[1]));
}

/**
 * Every text string in the rendered tree. Plain text is a string child; SVG text keeps its
 * words in a `content` prop on its span, so both are collected from the JSON snapshot.
 */
function textNodes(renderer: Root): string[] {
  const out: string[] = [];
  const walk = (node: unknown) => {
    if (typeof node === 'string') {
      out.push(node);
      return;
    }
    if (!node || typeof node !== 'object') return;
    const element = node as { props?: { content?: unknown }; children?: unknown[] | null };
    if (typeof element.props?.content === 'string') out.push(element.props.content);
    for (const child of element.children ?? []) walk(child);
  };
  walk(renderer.container.toJSON());
  return out;
}

describe('RunningSrrChart', () => {
  test('draws nothing until the parent reports a width', async () => {
    const renderer = await renderChart();
    expect(lineXs(renderer)).toEqual([]);
  });

  test('is one accessible image with the spoken result', async () => {
    const renderer = await renderChart();
    const images = renderer.container.queryAll((n) => n.props.accessibilityRole === 'image');
    expect(images).toHaveLength(1);
    expect(images[0].props.accessible).toBe(true);
    expect(images[0].props.accessibilityLabel).toBe(LABEL);
  });

  test('on a narrow card, the line stays inside the card width', async () => {
    const renderer = await renderChart();
    await layOut(renderer, NARROW);

    const xs = lineXs(renderer);
    expect(xs.length).toBeGreaterThan(0);
    for (const x of xs) {
      expect(x).toBeLessThanOrEqual(NARROW);
    }
    const [svg] = renderer.container.queryAll((n) => n.props.width === NARROW && n.props.height === HEIGHT);
    expect(svg).toBeDefined();
  });

  test('redraws to the new width when the layout changes, such as a rotation to a wider phone', async () => {
    const renderer = await renderChart();
    await layOut(renderer, NARROW);
    await layOut(renderer, WIDE);

    const xs = lineXs(renderer);
    expect(Math.max(...xs)).toBeGreaterThan(NARROW - 6);
    expect(Math.max(...xs)).toBeLessThanOrEqual(WIDE);
  });

  test('shows the probable label and the y-axis values', async () => {
    const renderer = await renderChart();
    await layOut(renderer, NARROW);

    const texts = textNodes(renderer);
    expect(texts).toContain(`Probable ${PROBABLE_SRR.toFixed(2)}`);
    const geometry = buildChartGeometry(VALUES, NARROW, HEIGHT, PROBABLE_SRR, PROBABLE_TOLERANCE);
    for (const tick of geometry.yTicks) {
      expect(texts).toContain(Number.isInteger(tick.value) ? String(tick.value) : tick.value.toFixed(1));
    }
  });
});
