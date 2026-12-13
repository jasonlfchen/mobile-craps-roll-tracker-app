import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';

import { BONETRACKER_TOTALS } from '@/domain/__fixtures__/bonetracker-rolls';
import { computeNumberStats } from '@/domain/number-stats';

import { numberStatLabel, totalsLabel } from './number-stat-label';
import { NumberDistribution } from './number-distribution';

const ROLLS = 142;
const LABEL = 'Number distribution, rolled counts against probable counts';

/** Every 142-roll session of all sevens: 7 is far above its range and 2 is far below. */
const ALL_SEVENS = computeNumberStats(Array(ROLLS).fill(7));

async function renderTable(stats = ALL_SEVENS, rollCount = ROLLS): Promise<Root> {
  const renderer = createRoot();
  await act(async () => {
    renderer.render(<NumberDistribution stats={stats} rollCount={rollCount} />);
  });
  return renderer;
}

/** Elements that are individually reachable by a screen reader (accessible rows). */
function accessibleRows(renderer: Root) {
  return renderer.container.queryAll((n) => n.props.accessible === true && typeof n.props.accessibilityLabel === 'string');
}

describe('NumberDistribution', () => {
  test('has a summary label for the whole table', async () => {
    const renderer = await renderTable();
    const [summary] = renderer.container.queryAll((n) => n.props.accessibilityLabel === LABEL);
    expect(summary).toBeDefined();
  });

  test('has one accessible row per total, plus the totals row', async () => {
    const renderer = await renderTable();
    expect(accessibleRows(renderer)).toHaveLength(12);
  });

  test('each row is labelled with the full spoken label for its number', async () => {
    const renderer = await renderTable();
    const labels = accessibleRows(renderer).map((n) => n.props.accessibilityLabel);
    for (const stat of ALL_SEVENS) {
      expect(labels).toContain(numberStatLabel(stat));
    }
    expect(labels).toContain(totalsLabel(ROLLS));
  });

  test('a number above its range is marked ▲ and says above range', async () => {
    const renderer = await renderTable();
    const seven = renderer.container.queryAll((n) => n.props.accessibilityLabel?.startsWith('Number 7,'))[0];
    expect(seven.props.accessibilityLabel).toMatch(/above range$/);
    expect(renderer.container.queryAll((n) => n.props.children === `▲ ${ROLLS}`)).toHaveLength(1);
  });

  test('a number below its range is marked ▼ and says below range', async () => {
    const renderer = await renderTable();
    const two = renderer.container.queryAll((n) => n.props.accessibilityLabel?.startsWith('Number 2,'))[0];
    expect(two.props.accessibilityLabel).toMatch(/below range$/);
    // Every total except 7 is never tossed in this session, so all ten of them are below range.
    expect(renderer.container.queryAll((n) => n.props.children === '▼ 0')).toHaveLength(10);
  });

  test('a number within its range has no mark and says within range', async () => {
    // The BoneTracker session has every total within its range.
    const renderer = await renderTable(computeNumberStats(BONETRACKER_TOTALS), 142);
    const three = renderer.container.queryAll((n) => n.props.accessibilityLabel?.startsWith('Number 3,'))[0];
    expect(three.props.accessibilityLabel).toMatch(/within range$/);
    expect(renderer.container.queryAll((n) => typeof n.props.children === 'string' && /[▲▼]/.test(n.props.children))).toHaveLength(0);
  });

  test('the column header row is hidden from screen readers', async () => {
    const renderer = await renderTable();
    const hidden = renderer.container.queryAll((n) => n.props.importantForAccessibility === 'no-hide-descendants');
    expect(hidden).toHaveLength(1);
  });

  test('an empty session still shows all 11 rows, all within range', async () => {
    const renderer = await renderTable(computeNumberStats([]), 0);
    expect(accessibleRows(renderer)).toHaveLength(12);
    const withinLabels = accessibleRows(renderer).filter((n) => n.props.accessibilityLabel.endsWith('within range'));
    expect(withinLabels).toHaveLength(11);
  });
});
