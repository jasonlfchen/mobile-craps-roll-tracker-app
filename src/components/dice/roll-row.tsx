import { Pressable, StyleSheet, Text, View } from 'react-native';

import { DieFace } from '@/components/dice/die-face';
import { outcomeColor, outcomeWords } from '@/components/dice/outcome-color';
import type { RollStep } from '@/domain/bets/table-state';
import type { RollAnalysis, AxisZone, Pitch } from '@/domain/roll';
import type { StoredRoll } from '@/db/rolls-repo';
import { colors, radius, spacing } from '@/theme/tokens';

export type AnalyzedRoll = StoredRoll & RollAnalysis & RollStep;

type RollRowProps = {
  roll: AnalyzedRoll;
  selected?: boolean;
  onPress?: () => void;
};

const PITCH_LABEL: Record<NonNullable<Pitch>, string> = {
  P: 'Primary',
  S: 'Single',
  X: 'Off-axis',
};

const ZONE_LABEL: Record<AxisZone, string> = {
  onAxis: 'On axis',
  leftOff: 'L off',
  rightOff: 'R off',
  bothOff: 'Both off',
};

/**
 * Chip text for a hard way. The two doubles with their own names are Aces (1-1, total 2) and
 * Boxcars (6-6, total 12); the others read "N hard", for example "6 hard".
 */
export function hardWayChip(hardWay: number): string {
  if (hardWay === 2) return 'Aces';
  if (hardWay === 12) return 'Boxcars';
  return `${hardWay} hard`;
}

/** One roll in the log: the two dice, the total, and the classification chips. */
export function RollRow({ roll, selected = false, onPress }: RollRowProps) {
  const chips = [
    roll.pitch ? PITCH_LABEL[roll.pitch] : 'Left off',
    ZONE_LABEL[roll.zone],
    roll.doublePitch ? 'Double pitch' : null,
    roll.hardWay != null ? hardWayChip(roll.hardWay) : null,
  ].filter((chip): chip is string => chip != null);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Roll ${roll.seq}, ${roll.leftDie} and ${roll.rightDie}, total ${roll.total}${
        outcomeWords(roll.outcome) ? `, ${outcomeWords(roll.outcome)}` : ''
      }`}
      accessibilityState={{ selected }}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.row, selected && styles.selected, pressed && styles.pressed]}>
      <Text style={styles.seq}>{roll.seq}</Text>
      <View style={styles.dice}>
        <DieFace face={roll.leftDie} size={34} tone="lavender" />
        <DieFace face={roll.rightDie} size={34} tone="peach" />
      </View>
      <View style={styles.middle}>
        <View style={styles.chipRow}>
          {chips.map((chip) => (
            <View key={chip} style={styles.chip}>
              <Text style={styles.chipText}>{chip}</Text>
            </View>
          ))}
        </View>
      </View>
      <Text style={[styles.total, { color: outcomeColor(roll.outcome) }]}>{roll.total}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    backgroundColor: colors.surface,
  },
  selected: {
    borderWidth: 1.5,
    borderColor: colors.lavender,
  },
  pressed: {
    opacity: 0.75,
  },
  seq: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '600',
    width: 26,
    fontVariant: ['tabular-nums'],
  },
  dice: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  middle: {
    flex: 1,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  chip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
    borderCurve: 'continuous',
    backgroundColor: colors.surfaceRaised,
  },
  chipText: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '600',
  },
  total: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '700',
    minWidth: 28,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
});
