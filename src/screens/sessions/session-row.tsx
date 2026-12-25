import { useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { GestureDetector, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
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

/**
 * One tap selects the session (`onPress`); a double tap opens it on the Roll tab (`onOpen`). Both are
 * recognised natively, so a double tap still counts when the JS thread is busy after the first tap
 * (selecting re-renders the hero card), and when the taps come from a UI test's native double tap.
 * The two run side by side, so selection is instant rather than waiting for a double tap to fail.
 */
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
  const [pressed, setPressed] = useState(false);
  const tap = useTapGesture({
    // Plain JS callbacks: no worklets, so Reanimated isn't needed.
    runOnJS: true,
    disableReanimated: true,
    testID: 'session-row-tap',
    onBegin: () => setPressed(true),
    onFinalize: () => setPressed(false),
    onActivate: () => onPress(),
  });
  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    runOnJS: true,
    disableReanimated: true,
    testID: 'session-row-double-tap',
    onActivate: () => onOpen(),
  });
  const gesture = useSimultaneousGestures(tap, doubleTap);

  return (
    <GestureDetector gesture={gesture}>
      <View
        accessible
        accessibilityRole="button"
        accessibilityLabel={`${session.name}, ${session.rollCount} rolls`}
        accessibilityHint="Selects the session. Double tap quickly to open the roll screen."
        accessibilityState={{ selected: active }}
        // A screen reader's double tap is "activate", which selects like a tap. The "open" action gives
        // those users the roll screen, since they cannot double tap the row itself.
        accessibilityActions={[{ name: 'activate' }, { name: 'open', label: 'Open roll screen' }]}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === 'activate') onPress();
          if (event.nativeEvent.actionName === 'open') onOpen();
        }}
        style={sessionRowStyle(active, pressed)}>
        <View style={styles.text}>
          <Text style={styles.title} numberOfLines={1}>
            {session.name}
          </Text>
          <Text style={styles.meta}>
            {new Date(session.updatedAt).toLocaleDateString()} · {session.rollCount} rolls
          </Text>
        </View>
        <SymbolView name="chevron.right" tintColor={colors.textMuted} size={14} />
      </View>
    </GestureDetector>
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
