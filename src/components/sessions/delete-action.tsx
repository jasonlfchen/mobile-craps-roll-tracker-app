import { Pressable, StyleSheet, Text, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { SymbolView } from 'expo-symbols';

import { colors, radius, spacing } from '@/theme/tokens';

export const DELETE_ICON_SIZE = 22;

/**
 * 0 while the row is closed, 1 once it starts to open. The button is only visible during a swipe.
 * Marked as a worklet because it is called from the useAnimatedStyle callback, which runs on the
 * UI thread. Without the directive that call fails at runtime.
 */
export function deleteActionOpacity(progress: number): number {
  'worklet';
  return progress === 0 ? 0 : 1;
}

/**
 * Full-height red button. `flex: 1` makes it fill the wrapper, which the swipe layer stretches to
 * the row's height. Without it the button shrinks to its content and looks smaller.
 */
export function deleteButtonStyle(pressed: boolean): ViewStyle {
  return pressed ? { ...buttonBase, opacity: 0.75 } : buttonBase;
}

const buttonBase: ViewStyle = {
  flex: 1,
  justifyContent: 'center',
  alignItems: 'center',
  gap: spacing.xs,
  paddingHorizontal: spacing.lg,
  marginLeft: spacing.sm,
  borderRadius: radius.md,
  borderCurve: 'continuous',
  backgroundColor: colors.danger,
};

/**
 * The Delete button sits behind a session row. It is fully transparent while the row is closed,
 * so it only shows once the user starts swiping, even briefly during a tap.
 */
export function DeleteAction({
  progress,
  sessionName,
  onPress,
}: {
  progress: SharedValue<number>;
  sessionName: string;
  onPress: () => void;
}) {
  const visibility = useAnimatedStyle(() => ({ opacity: deleteActionOpacity(progress.value) }));
  return (
    <Animated.View style={visibility}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Delete ${sessionName}`}
        style={({ pressed }) => deleteButtonStyle(pressed)}
        onPress={onPress}>
        <SymbolView
          name={{ ios: 'trash', android: 'delete', web: 'delete' }}
          tintColor={colors.text}
          size={DELETE_ICON_SIZE}
        />
        <Text style={styles.label}>Delete</Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  label: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
  },
});
