import { StyleSheet, View } from 'react-native';

import { groupStatLabel, hardWayStatLabel } from '@/components/stats/group-stat-label';
import { formatPercent, formatSignedPercent } from '@/components/stats/percent-format';
import { FitText } from '@/components/ui/fit-text';
import { SurfaceCard } from '@/components/ui/surface-card';
import type { GroupStat } from '@/domain/group-stats';
import type { HardWayStat } from '@/domain/hard-way-stats';
import { colors, radius, spacing } from '@/theme/tokens';

type BetGroupsTableProps = {
  stats: GroupStat[];
};

/**
 * The bet groups table: for each bet group, how many rolls landed in it, its share of rolls
 * against the expected share, and its group-to-seven ratio (GSR). Mirrors TossStats A24:K30.
 */
export function BetGroupsTable({ stats }: BetGroupsTableProps) {
  return (
    <SurfaceCard padded={false} style={styles.card}>
      <View
        style={[styles.row, styles.headerRow]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        <FitText style={[styles.cell, styles.headerText, styles.nameCol]}>Group</FitText>
        <FitText style={[styles.cell, styles.headerText, styles.tossedCol]}>Tossed</FitText>
        <FitText style={[styles.cell, styles.headerText, styles.shareCol]}>% Rolls</FitText>
        <FitText style={[styles.cell, styles.headerText, styles.shareCol]}>Expected</FitText>
        <FitText style={[styles.cell, styles.headerText, styles.diffCol]}>% Diff</FitText>
        <FitText style={[styles.cell, styles.headerText, styles.gsrCol]}>GSR</FitText>
      </View>

      {stats.map((stat) => (
        <View
          key={stat.id}
          style={styles.row}
          accessible
          accessibilityRole="text"
          accessibilityLabel={groupStatLabel(stat)}>
          <FitText style={[styles.cell, styles.nameText, styles.nameCol]}>{stat.name}</FitText>
          <FitText style={[styles.cell, styles.bodyStrong, styles.tossedCol]}>{String(stat.tossed)}</FitText>
          <FitText style={[styles.cell, styles.body, styles.shareCol]}>{formatPercent(stat.percentOfRolls)}</FitText>
          <FitText style={[styles.cell, styles.body, styles.shareCol]}>{formatPercent(stat.expectedPercent)}</FitText>
          <FitText style={[styles.cell, styles.body, styles.diffCol]}>
            {formatSignedPercent(stat.percentDifference)}
          </FitText>
          <FitText style={[styles.cell, styles.body, styles.gsrCol]}>
            {stat.gsr == null ? '—' : stat.gsr.toFixed(2)}
          </FitText>
        </View>
      ))}
    </SurfaceCard>
  );
}

type HardWayNumbersTableProps = {
  stats: HardWayStat[];
};

/**
 * The Hard Way Numbers table: how many rolls came up as each double, against the expected
 * 1 in 36. Mirrors TossStats L24:P30.
 */
export function HardWayNumbersTable({ stats }: HardWayNumbersTableProps) {
  return (
    <SurfaceCard padded={false} style={styles.card}>
      <View
        style={[styles.row, styles.headerRow]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        <FitText style={[styles.cell, styles.headerText, styles.nameCol]}>Hard way</FitText>
        <FitText style={[styles.cell, styles.headerText, styles.tossedCol]}>Tossed</FitText>
        <FitText style={[styles.cell, styles.headerText, styles.shareCol]}>% Rolls</FitText>
        <FitText style={[styles.cell, styles.headerText, styles.shareCol]}>Expected</FitText>
      </View>

      {stats.map((stat) => (
        <View
          key={stat.id}
          style={styles.row}
          accessible
          accessibilityRole="text"
          accessibilityLabel={hardWayStatLabel(stat)}>
          <FitText style={[styles.cell, styles.nameText, styles.nameCol]}>{stat.name}</FitText>
          <FitText style={[styles.cell, styles.bodyStrong, styles.tossedCol]}>{String(stat.tossed)}</FitText>
          <FitText style={[styles.cell, styles.body, styles.shareCol]}>{formatPercent(stat.percentOfRolls, 2)}</FitText>
          <FitText style={[styles.cell, styles.body, styles.shareCol]}>
            {formatPercent(stat.expectedPercent, 2)}
          </FitText>
        </View>
      ))}
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 0,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    borderCurve: 'continuous',
  },
  headerRow: {
    paddingBottom: spacing.xs,
  },
  cell: {
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
    minWidth: 0,
  },
  headerText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  nameText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'left',
  },
  bodyStrong: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '600',
  },
  body: {
    color: colors.textMuted,
    fontSize: 14,
  },
  // Proportional columns so each table fills the card and shrinks with the screen.
  nameCol: {
    flex: 1.3,
  },
  tossedCol: {
    flex: 1,
  },
  shareCol: {
    flex: 1.2,
  },
  diffCol: {
    flex: 1.1,
  },
  gsrCol: {
    flex: 0.9,
  },
});
