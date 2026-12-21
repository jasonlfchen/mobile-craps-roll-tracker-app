import { StyleSheet, Text, View } from 'react-native';

import { describeBets } from '@/domain/bets/describe-bets';
import { PRESS_STYLE_TEXT, type PressRow as PressRowData } from '@/domain/coach/edge/press-variants';
import { colors, spacing, typography } from '@/theme/tokens';

import { flatComparisonLine, pressLine } from './edge-format';

type PressRowProps = { row: PressRowData; tableMinimum: number };

/** One pressed bet: its bets, where $2,000 ended on each half, and the same bet flat. */
export function PressRow({ row, tableMinimum }: PressRowProps) {
  const title = `${row.baseLabel}, ${PRESS_STYLE_TEXT[row.style]}`;
  return (
    <View style={styles.row} accessible accessibilityLabel={title}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.bets}>{`Bets: ${describeBets(row.strategy, tableMinimum)}`}</Text>
      <Text style={styles.replay}>{pressLine(row)}</Text>
      <Text style={styles.flat}>{flatComparisonLine(row)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  title: {
    ...typography.heading,
    color: colors.text,
  },
  bets: {
    ...typography.caption,
    color: colors.lavender,
  },
  replay: {
    ...typography.body,
    color: colors.text,
  },
  flat: {
    ...typography.caption,
    color: colors.textMuted,
  },
});
