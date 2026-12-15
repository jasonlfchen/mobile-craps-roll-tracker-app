import type { Root } from 'test-renderer';

import { BONETRACKER_ROLLS, BONETRACKER_TOTALS } from '@/domain/__fixtures__/bonetracker-rolls';
import { computeGroupStats } from '@/domain/group-stats';
import { computeHardWayStats } from '@/domain/hard-way-stats';
import { renderElement } from '@/testUtils';

import { BoxNumbersTable, HardWayNumbersTable } from './bet-tables';
import { groupStatLabel, hardWayStatLabel } from './group-stat-label';

const GROUPS = computeGroupStats(BONETRACKER_TOTALS);
const HARD_WAYS = computeHardWayStats(BONETRACKER_ROLLS.map((r) => r.expected.hardWay));

/** Elements a screen reader can reach individually: the accessible rows. */
function accessibleLabels(renderer: Root): string[] {
  return renderer.container
    .queryAll((n) => n.props.accessible === true && typeof n.props.accessibilityLabel === 'string')
    .map((n) => n.props.accessibilityLabel);
}

describe('BoxNumbersTable', () => {
  test('has one accessible row per bet group', async () => {
    const renderer = await renderElement(<BoxNumbersTable stats={GROUPS} />);
    expect(accessibleLabels(renderer)).toHaveLength(6);
  });

  test('each row is labelled with the full spoken label for its group', async () => {
    const renderer = await renderElement(<BoxNumbersTable stats={GROUPS} />);
    const labels = accessibleLabels(renderer);
    for (const stat of GROUPS) expect(labels).toContain(groupStatLabel(stat));
  });

  test('shows the Across share of rolls and its difference as on the sheet', async () => {
    const renderer = await renderElement(<BoxNumbersTable stats={GROUPS} />);
    const texts = renderer.container.queryAll((n) => typeof n.props.children === 'string').map((n) => n.props.children);
    expect(texts).toContain('62.0%');
    expect(texts).toContain('66.7%');
    expect(texts).toContain('-4.7%');
    expect(texts).toContain('3.38');
  });

  test('shows a dash for every share before any roll', async () => {
    const renderer = await renderElement(<BoxNumbersTable stats={computeGroupStats([])} />);
    const texts = renderer.container.queryAll((n) => typeof n.props.children === 'string').map((n) => n.props.children);
    expect(texts.filter((t) => t === '—').length).toBeGreaterThanOrEqual(6);
  });
});

describe('HardWayNumbersTable', () => {
  test('has one accessible row per hard way', async () => {
    const renderer = await renderElement(<HardWayNumbersTable stats={HARD_WAYS} />);
    expect(accessibleLabels(renderer)).toHaveLength(6);
  });

  test('each row is labelled with the full spoken label for its hard way', async () => {
    const renderer = await renderElement(<HardWayNumbersTable stats={HARD_WAYS} />);
    const labels = accessibleLabels(renderer);
    for (const stat of HARD_WAYS) expect(labels).toContain(hardWayStatLabel(stat));
  });

  test('shows 2.78% expected for every hard way', async () => {
    const renderer = await renderElement(<HardWayNumbersTable stats={HARD_WAYS} />);
    const expected = renderer.container.queryAll((n) => n.props.children === '2.78%');
    expect(expected.length).toBe(6);
  });
});
