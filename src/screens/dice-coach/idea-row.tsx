import { StyleSheet, Text, View } from 'react-native';

import type { EdgeVerdict, HalfResult } from '@/domain/coach/edge/edge-table';
import { colors, radius, spacing, typography } from '@/theme/tokens';

import { resultLine, VERDICT_LABELS } from './edge-format';

type IdeaRowProps = {
  title: string;
  /** What the strategy actually bets, written by the app from the bets themselves. Only ideas have one. */
  bets?: string;
  /** The model's one-sentence reason. Only ideas have one. */
  rationale?: string;
  fairHouseEdge: number;
  firstHalf: HalfResult;
  heldOut: HalfResult;
  verdict: EdgeVerdict;
};

/** One bet or idea: its name, its verdict, and the numbers behind the verdict. */
export function IdeaRow({ title, bets, rationale, fairHouseEdge, firstHalf, heldOut, verdict }: IdeaRowProps) {
  const held = verdict === 'held-up';
  const label = VERDICT_LABELS[verdict];
  return (
    <View style={styles.row} accessible accessibilityLabel={`${title}: ${label}`}>
      <View style={styles.header}>
        <Text style={styles.title}>{title}</Text>
        <Text style={[styles.badge, held ? styles.badgeHeld : styles.badgePlain]}>{label}</Text>
      </View>
      {bets ? <Text style={styles.bets}>{`Bets: ${bets}`}</Text> : null}
      {rationale ? <Text style={styles.rationale}>{rationale}</Text> : null}
      <Text style={styles.numbers}>{resultLine(fairHouseEdge, firstHalf, heldOut)}</Text>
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
