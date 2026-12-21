import { StyleSheet, Text, View } from 'react-native';

import { influenceCellLabel, INFLUENCE_CAVEAT, influenceHeadline } from '@/components/stats/dice-influence-label';
import { FitText } from '@/components/ui/fit-text';
import { SurfaceCard } from '@/components/ui/surface-card';
import type { DiceInfluence } from '@/domain/dice-influence';
import { colors, radius, spacing } from '@/theme/tokens';

type DiceInfluenceSectionProps = {
  result: DiceInfluence;
};

/**
 * The dice-influence section: the headline test, one row per face pair (dice 1 and dice 2, order
 * ignored) with tossed against expected counts, the ordered cross-check, and the caveat.
 */
export function DiceInfluenceSection({ result }: DiceInfluenceSectionProps) {
  if (result.status === 'too-few-rolls') {
    return (
      <SurfaceCard style={styles.card}>
        <Text style={styles.headline}>{influenceHeadline(result)}</Text>
      </SurfaceCard>
    );
  }

  return (
    <SurfaceCard padded={false} style={styles.card}>
      <View style={styles.intro}>
        <Text style={styles.headline} accessibilityRole="text">
          {influenceHeadline(result)}
        </Text>
        <Text style={styles.caption}>
          Chi-squared over 21 face pairs, {result.df} degrees of freedom, {result.rollCount} rolls.
        </Text>
      </View>

      <View
        style={[styles.row, styles.headerRow]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        <FitText style={[styles.cell, styles.headerText, styles.nameCol]}>Faces</FitText>
        <FitText style={[styles.cell, styles.headerText, styles.countCol]}>Tossed</FitText>
        <FitText style={[styles.cell, styles.headerText, styles.countCol]}>Expected</FitText>
      </View>

      {result.cells.map((cell) => (
        <View
          key={cell.key}
          style={styles.row}
          accessible
          accessibilityRole="text"
          accessibilityLabel={influenceCellLabel(cell)}>
          <FitText style={[styles.cell, styles.nameText, styles.nameCol]}>{cell.key}</FitText>
          <FitText style={[styles.cell, styles.bodyStrong, styles.countCol]}>{String(cell.observed)}</FitText>
          <FitText style={[styles.cell, styles.body, styles.countCol]}>{cell.expected.toFixed(1)}</FitText>
        </View>
      ))}

      <View style={styles.footer}>
        <Text style={styles.caption}>
          Left and right kept apart (36 outcomes, as the workbook runs it): p = {result.ordered.p.toFixed(3)}.
        </Text>
        <Text style={styles.caveat}>{INFLUENCE_CAVEAT}</Text>
      </View>
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 0,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
  },
  intro: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.xs,
  },
  headline: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
  },
  caption: {
    color: colors.textMuted,
    fontSize: 13,
  },
  caveat: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.xs,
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
  nameCol: {
    flex: 1.3,
  },
  countCol: {
    flex: 1,
  },
  footer: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    gap: spacing.xs,
  },
});
