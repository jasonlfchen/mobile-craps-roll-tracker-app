import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, spacing } from '@/theme/tokens';

export type RoundActionTone = 'lavender' | 'peach' | 'sky' | 'mint' | 'neutral';

const TONE_BACKGROUND: Record<RoundActionTone, string> = {
  lavender: colors.lavender,
  peach: colors.peach,
  sky: colors.sky,
  mint: colors.mint,
  neutral: colors.surfaceRaised,
};

type RoundActionProps = {
  label: string;
  icon: ReactNode;
  tone?: RoundActionTone;
  onPress: () => void;
  disabled?: boolean;
  accessibilityHint?: string;
  /** Layout from the parent, such as `flex: 1` to share a row. Without it the button takes its own size. */
  style?: StyleProp<ViewStyle>;
};

/** Circular icon button with a caption underneath, as in the reference "Top Up / Swap" row. */
export function RoundAction({
  label,
  icon,
  tone = 'neutral',
  onPress,
  disabled,
  accessibilityHint,
  style,
}: RoundActionProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.wrapper, style, pressed && styles.pressed, disabled && styles.disabled]}>
      <View style={[styles.circle, { backgroundColor: TONE_BACKGROUND[tone] }]}>{icon}</View>
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  circle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '500',
  },
  pressed: {
    opacity: 0.7,
    transform: [{ scale: 0.97 }],
  },
  disabled: {
    opacity: 0.4,
  },
});
