import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SymbolView } from 'expo-symbols';

import { colors, spacing } from '@/theme/tokens';

type SectionHeaderProps = {
  title: string;
  trailing?: ReactNode;
  /** When set, the header becomes a button that shows a chevron and calls this on press. */
  onToggle?: () => void;
  /** Only used with `onToggle`: true when the section's content is hidden. */
  collapsed?: boolean;
};

export function SectionHeader({ title, trailing, onToggle, collapsed = false }: SectionHeaderProps) {
  if (!onToggle) {
    return (
      <View style={styles.row} accessibilityRole="header">
        <Text style={styles.title}>{title}</Text>
        {trailing}
      </View>
    );
  }

  return (
    <View style={styles.row}>
      <Pressable
        style={({ pressed }) => [styles.toggle, pressed && styles.pressed]}
        hitSlop={8}
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded: !collapsed }}
        accessibilityHint={collapsed ? 'Double tap to expand' : 'Double tap to collapse'}>
        <Text style={styles.title}>{title}</Text>
        <View style={[styles.chevron, collapsed && styles.chevronCollapsed]}>
          <SymbolView
            name={{ ios: 'chevron.down', android: 'expand_more', web: 'expand_more' }}
            tintColor={colors.textMuted}
            size={14}
          />
        </View>
      </Pressable>
      {trailing}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: spacing.md,
  },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexShrink: 1,
  },
  pressed: {
    opacity: 0.6,
  },
  chevron: {
    transform: [{ rotate: '0deg' }],
  },
  chevronCollapsed: {
    transform: [{ rotate: '-90deg' }],
  },
  title: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '700',
  },
});
