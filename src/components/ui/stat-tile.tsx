import type { ReactNode } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { SymbolView } from 'expo-symbols';

import { colors, radius, spacing } from '@/theme/tokens';

type StatTileProps = {
  label: string;
  value: string;
  unit?: string;
  /** Optional visual (ring, sparkline) rendered beneath the value. */
  footer?: ReactNode;
  accent?: string;
  /** When set, an "i" button in the top-right corner shows this text in an alert. */
  info?: string;
};

/** A labelled metric with tabular numerals, matching the reference "Heart Rate" tiles. */
export function StatTile({ label, value, unit, footer, accent = colors.text, info }: StatTileProps) {
  return (
    <View style={styles.tile} accessibilityRole="summary" accessibilityLabel={`${label} ${value}${unit ? ` ${unit}` : ''}`}>
      {info ? (
        <Pressable
          style={({ pressed }) => [styles.infoButton, pressed && styles.pressed]}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={`About ${label}`}
          onPress={() => Alert.alert(label, info)}
        >
          <SymbolView
            name={{ ios: 'info.circle', android: 'info', web: 'info' }}
            tintColor={colors.textMuted}
            size={16}
          />
        </Pressable>
      ) : null}
      <Text style={styles.label}>{label}</Text>
      <View style={styles.valueRow}>
        <Text selectable style={[styles.value, { color: accent }]}>
          {value}
        </Text>
        {unit ? <Text style={styles.unit}>{unit}</Text> : null}
      </View>
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    minWidth: 140,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    padding: spacing.lg,
    gap: spacing.sm,
  },
  label: {
    color: colors.textMuted,
    fontSize: 14,
    fontWeight: '500',
  },
  valueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.xs,
  },
  value: {
    fontSize: 30,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  unit: {
    color: colors.textMuted,
    fontSize: 14,
    fontWeight: '500',
  },
  footer: {
    marginTop: spacing.xs,
  },
  infoButton: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    zIndex: 1,
  },
  pressed: {
    opacity: 0.6,
  },
});
