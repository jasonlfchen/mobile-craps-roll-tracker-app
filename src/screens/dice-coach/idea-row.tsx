import { StyleSheet, Text, View } from 'react-native';

import type { EdgeVerdict, HalfResult } from '@/domain/coach/edge/edge-table';
import { colors, radius, spacing, typography } from '@/theme/tokens';

import { resultLine, spokenLabel, VERDICT_LABELS } from './edge-format';

type IdeaRowProps = {
  title: string;
  /** What the strategy actually bets, written by the app from the bets themselves. Only ideas have one. */
  bets?: string;
  /** The model's one-sentence reason. Only ideas have one. */
  rationale?: string;
  /** The bankroll replay, already worded. Only ideas have one. */
  replay?: string;
  /** True for the idea that made the most on the held-out rolls. */
  mostProfit?: boolean;
  fairHouseEdge: number;
  firstHalf: HalfResult;
  heldOut: HalfResult;
  verdict: EdgeVerdict;
};

/** One bet or idea: its name, its verdict, and the numbers behind the verdict. */
export function IdeaRow({
  title,
  bets,
  rationale,
  replay,
  mostProfit,
  fairHouseEdge,
  firstHalf,
  heldOut,
  verdict,
}: IdeaRowProps) {
  const held = verdict === 'held-up';
  const label = VERDICT_LABELS[verdict];
  const numbers = resultLine(fairHouseEdge, firstHalf, heldOut);
  const accessibilityLabel = spokenLabel([
    `${title}: ${label}${mostProfit ? ', most profit' : ''}`,
    bets ? `Bets: ${bets}` : undefined,
    rationale,
    replay,
    numbers,
  ]);
  return (
    <View style={styles.row} accessible accessibilityRole="text" accessibilityLabel={accessibilityLabel}>
      <View style={styles.header}>
        <Text style={styles.title}>{title}</Text>
        <View style={styles.badges}>
          {mostProfit ? <Text style={[styles.badge, styles.badgeProfit]}>Most profit</Text> : null}
          <Text style={[styles.badge, held ? styles.badgeHeld : styles.badgePlain]}>{label}</Text>
        </View>
      </View>
      {bets ? <Text style={styles.bets}>{`Bets: ${bets}`}</Text> : null}
      {rationale ? <Text style={styles.rationale}>{rationale}</Text> : null}
      {replay ? <Text style={styles.replay}>{replay}</Text> : null}
      <Text style={styles.numbers}>{numbers}</Text>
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
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  title: {
    ...typography.heading,
    color: colors.text,
    flexShrink: 1,
  },
  badge: {
    ...typography.caption,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  badges: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  badgeProfit: {
    backgroundColor: colors.peach,
    color: colors.textOnAccent,
  },
  replay: {
    ...typography.body,
    color: colors.text,
  },
  badgeHeld: {
    backgroundColor: colors.success,
    color: colors.textOnAccent,
  },
  badgePlain: {
    backgroundColor: colors.surfaceRaised,
    color: colors.textMuted,
  },
  bets: {
    ...typography.caption,
    color: colors.lavender,
  },
  rationale: {
    ...typography.body,
    color: colors.text,
  },
  numbers: {
    ...typography.caption,
    color: colors.textMuted,
  },
});
