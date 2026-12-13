import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { SymbolView } from 'expo-symbols';

import type { SessionSummary } from '@/db/sessions-repo';
import { colors, radius, spacing } from '@/theme/tokens';

/**
 * Row background and border. The press highlight is opaque on purpose: a faded row would let the
 * Delete button behind it show through during a tap.
 */
export function sessionRowStyle(active: boolean, pressed: boolean): StyleProp<ViewStyle> {
  return [styles.row, active && styles.rowActive, pressed && styles.rowPressed];
}

export function SessionRow({
  session,
  active,
  onPress,
  onOpen,
}: {
  session: SessionSummary;
  active: boolean;
  onPress: () => void;
  onOpen: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${session.name}, ${session.rollCount} rolls`}
      accessibilityHint="Selects the session. Double tap quickly to open the roll screen."
      accessibilityState={{ selected: active }}
      // A double tap is the screen-reader activation gesture, so this action gives those users the roll screen too.
      accessibilityActions={[{ name: 'open', label: 'Open roll screen' }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'open') onOpen();
      }}
      onPress={onPress}
      style={({ pressed }) => sessionRowStyle(active, pressed)}>
      <View style={styles.text}>
        <Text style={styles.title} numberOfLines={1}>
          {session.name}
        </Text>
        <Text style={styles.meta}>
          {new Date(session.updatedAt).toLocaleDateString()} · {session.rollCount} rolls
        </Text>
      </View>
      <SymbolView name="chevron.right" tintColor={colors.textMuted} size={14} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    backgroundColor: colors.surface,
  },
  rowActive: {
    borderWidth: 1.5,
    borderColor: colors.lavender,
  },
  rowPressed: {
    backgroundColor: colors.surfaceRaised,
  },
  text: {
    flex: 1,
    gap: 2,
  },
  title: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '600',
  },
  meta: {
    color: colors.textMuted,
    fontSize: 13,
  },
});
