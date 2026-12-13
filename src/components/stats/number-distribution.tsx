import { StyleSheet, Text, type TextProps, View } from 'react-native';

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
          <FitText style={[styles.cell, styles.headerText, styles.numberCol]}>#</FitText>
          <FitText style={[styles.cell, styles.headerText, styles.tossedCol]}>Tossed</FitText>
          <FitText style={[styles.cell, styles.headerText, styles.probableCol]}>Probable</FitText>
          <FitText style={[styles.cell, styles.headerText, styles.diffCol]}>Diff</FitText>
          <FitText style={[styles.cell, styles.headerText, styles.rangeCol]}>{`${STANDARD_DEVIATIONS} SD range`}</FitText>
        </View>

        {stats.map((stat) => (
          <NumberRow key={stat.total} stat={stat} />
        ))}

        <View style={[styles.row, styles.totalsRow]} accessible accessibilityRole="text" accessibilityLabel={totalsLabel(rollCount)}>
          <FitText style={[styles.cell, styles.totalText, styles.numberCol]}>Total</FitText>
          <FitText style={[styles.cell, styles.totalText, styles.tossedCol]}>{String(rollCount)}</FitText>
          <FitText style={[styles.cell, styles.totalText, styles.probableCol]}>{String(rollCount)}</FitText>
          <FitText style={[styles.cell, styles.totalText, styles.diffCol]}>—</FitText>
          <FitText style={[styles.cell, styles.totalText, styles.rangeCol]}>—</FitText>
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
      <FitText style={[styles.cell, styles.numberText, styles.numberCol]}>{String(stat.total)}</FitText>
      <FitText style={[styles.cell, styles.tossedText, flagged && styles.flaggedText, styles.tossedCol]}>
        {arrow ? `${arrow} ${stat.tossed}` : String(stat.tossed)}
      </FitText>
      <FitText style={[styles.cell, styles.bodyText, styles.probableCol]}>{stat.probable.toFixed(1)}</FitText>
      <FitText style={[styles.cell, styles.bodyText, styles.diffCol]}>{diff}</FitText>
      <FitText style={[styles.cell, styles.bodyText, styles.rangeCol]}>
        {`${stat.low.toFixed(1)}–${stat.high.toFixed(1)}`}
      </FitText>
    </View>
  );
}

/**
 * Text that never wraps: it stays on one line and shrinks its font to fit the column,
 * down to 60% of its size, so every cell scales with the screen width.
 */
function FitText({ style, ...props }: TextProps) {
  return (
    <Text
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.6}
      style={style}
      {...props}
    />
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
    textAlign: 'right',
    minWidth: 0,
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
  // Proportional columns so the table always fills the card and shrinks with the screen.
  numberCol: {
    flex: 0.7,
  },
  tossedCol: {
    flex: 1.2,
  },
  probableCol: {
    flex: 1.2,
  },
  diffCol: {
    flex: 1.1,
  },
  rangeCol: {
    flex: 2.2,
  },
});
