import { StyleSheet, Text, View } from 'react-native';

import { SurfaceCard } from '@/components/ui/surface-card';
import { numberStatLabel, totalsLabel } from '@/components/stats/number-stat-label';
import { type NumberStat, STANDARD_DEVIATIONS } from '@/domain/number-stats';
import { colors, radius, spacing } from '@/theme/tokens';

type NumberDistributionProps = {
  stats: NumberStat[];
  rollCount: number;
};

/**
 * Tossed vs probable count for each total 2–12, with the 2 SD range. A number outside its
 * range is marked ▲ (above) or ▼ (below) and shaded. The marks are visual only: the spoken
 * label of each row says "above range" or "below range" too.
 */
export function NumberDistribution({ stats, rollCount }: NumberDistributionProps) {
  return (
    <View accessibilityRole="summary" accessibilityLabel="Number distribution, rolled counts against probable counts">
      <SurfaceCard padded={false} style={styles.card}>
        <View
          style={[styles.row, styles.headerRow]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants">
          <Text style={[styles.cell, styles.headerText, styles.numberCol]}>#</Text>
          <Text style={[styles.cell, styles.headerText, styles.tossedCol]}>Tossed</Text>
          <Text style={[styles.cell, styles.headerText, styles.probableCol]}>Probable</Text>
          <Text style={[styles.cell, styles.headerText, styles.diffCol]}>Diff</Text>
          <Text style={[styles.cell, styles.headerText, styles.rangeCol]}>{`${STANDARD_DEVIATIONS} SD range`}</Text>
        </View>

        {stats.map((stat) => (
          <NumberRow key={stat.total} stat={stat} />
        ))}

        <View style={[styles.row, styles.totalsRow]} accessible accessibilityRole="text" accessibilityLabel={totalsLabel(rollCount)}>
          <Text style={[styles.cell, styles.totalText, styles.numberCol]}>Total</Text>
          <Text style={[styles.cell, styles.totalText, styles.tossedCol]}>{String(rollCount)}</Text>
          <Text style={[styles.cell, styles.totalText, styles.probableCol]}>{String(rollCount)}</Text>
          <Text style={[styles.cell, styles.totalText, styles.diffCol]}>—</Text>
          <Text style={[styles.cell, styles.totalText, styles.rangeCol]}>—</Text>
        </View>
      </SurfaceCard>
    </View>
  );
}

function NumberRow({ stat }: { stat: NumberStat }) {
  const flagged = stat.status !== 'within';
  const arrow = stat.status === 'above' ? '▲' : stat.status === 'below' ? '▼' : '';
  const diff = `${stat.difference >= 0 ? '+' : ''}${stat.difference.toFixed(1)}`;

  return (
    <View
      style={[styles.row, flagged && styles.flaggedRow]}
      accessible
      accessibilityRole="text"
      accessibilityLabel={numberStatLabel(stat)}>
      <Text style={[styles.cell, styles.numberText, styles.numberCol]}>{String(stat.total)}</Text>
      <Text style={[styles.cell, styles.tossedText, flagged && styles.flaggedText, styles.tossedCol]}>
        {arrow ? `${arrow} ${stat.tossed}` : String(stat.tossed)}
      </Text>
      <Text style={[styles.cell, styles.bodyText, styles.probableCol]}>{stat.probable.toFixed(1)}</Text>
      <Text style={[styles.cell, styles.bodyText, styles.diffCol]}>{diff}</Text>
      <Text style={[styles.cell, styles.bodyText, styles.rangeCol]}>
        {`${stat.low.toFixed(1)}–${stat.high.toFixed(1)}`}
      </Text>
    </View>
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
  totalsRow: {
    marginTop: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  flaggedRow: {
    backgroundColor: colors.surfaceRaised,
  },
  cell: {
    fontVariant: ['tabular-nums'],
  },
  headerText: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  numberText: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
  },
  tossedText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '600',
  },
  flaggedText: {
    color: colors.peach,
    fontWeight: '700',
  },
  bodyText: {
    color: colors.textMuted,
    fontSize: 14,
  },
  totalText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
  },
  numberCol: {
    width: 36,
  },
  tossedCol: {
    width: 66,
  },
  probableCol: {
    width: 66,
  },
  diffCol: {
    width: 56,
  },
  rangeCol: {
    flex: 1,
  },
});
