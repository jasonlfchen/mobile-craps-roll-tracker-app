import { BONETRACKER_ROLLS, BONETRACKER_TOTALS } from '@/domain/__fixtures__/bonetracker-rolls';
import { computeGroupStats } from '@/domain/group-stats';
import { computeHardWayStats } from '@/domain/hard-way-stats';

import { groupStatLabel, hardWayStatLabel } from './group-stat-label';

describe('groupStatLabel', () => {
  const rows = computeGroupStats(BONETRACKER_TOTALS);
  const byName = (name: string) => rows.find((r) => r.name === name)!;

  test('reads every figure of the Across row for the BoneTracker session', () => {
    expect(groupStatLabel(byName('Across'))).toBe(
      'Across, tossed 88, probable 94.7, 62.0 percent of rolls, expected 66.7 percent, ' +
        'difference minus 4.7 percent, group to seven ratio 3.38',
    );
  });

  test('says plus for a group above its expected share', () => {
    expect(groupStatLabel(byName('World'))).toContain('difference plus 4.7 percent');
  });

  test('starts with the group name and a comma so tests can match the prefix', () => {
    for (const row of rows) expect(groupStatLabel(row).startsWith(`${row.name},`)).toBe(true);
  });

  test('an empty session says there are no rolls, no difference and no sevens yet', () => {
    const label = groupStatLabel(computeGroupStats([])[0]);
    expect(label).toBe(
      'Across, tossed 0, probable 0.0, no rolls yet, expected 66.7 percent, no difference yet, no sevens yet',
    );
  });

  test('rolls without a seven say no sevens yet but still give the percentages', () => {
    const label = groupStatLabel(computeGroupStats([6, 8])[0]);
    expect(label).toContain('100.0 percent of rolls');
    expect(label.endsWith('no sevens yet')).toBe(true);
  });
});

describe('hardWayStatLabel', () => {
  const rows = computeHardWayStats(BONETRACKER_ROLLS.map((r) => r.expected.hardWay));
  const byName = (name: string) => rows.find((r) => r.name === name)!;

  test('reads a numbered hard way as "Hard way N"', () => {
    expect(hardWayStatLabel(byName('H6'))).toBe(
      'Hard way 6, tossed 5, 3.52 percent of rolls, expected 2.78 percent',
    );
  });

  test('keeps the names Aces and Boxcars', () => {
    expect(hardWayStatLabel(byName('Aces')).startsWith('Aces,')).toBe(true);
    expect(hardWayStatLabel(byName('Boxcars')).startsWith('Boxcars,')).toBe(true);
  });

  test('an empty session says there are no rolls yet', () => {
    expect(hardWayStatLabel(computeHardWayStats([])[0])).toBe('Hard way 4, tossed 0, no rolls yet, expected 2.78 percent');
  });
});
