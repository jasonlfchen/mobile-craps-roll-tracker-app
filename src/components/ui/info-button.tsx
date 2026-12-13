import { Alert, Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { SymbolView } from 'expo-symbols';

import { colors } from '@/theme/tokens';

type InfoButtonProps = {
  /** Title of the alert, and the name in the button's label: "About <label>". */
  label: string;
  /** Explanation shown in the alert. */
  info: string;
  /** Optional placement, for example an absolute corner position. */
  style?: StyleProp<ViewStyle>;
};

/** A small "i" button that explains a metric in an alert. */
export function InfoButton({ label, info, style }: InfoButtonProps) {
  return (
    <Pressable
      style={({ pressed }) => [style, pressed && styles.pressed]}
      hitSlop={12}
      accessibilityRole="button"
      accessibilityLabel={`About ${label}`}
      accessibilityHint="Shows what this means"
      onPress={() => Alert.alert(label, info)}
    >
      <SymbolView
        name={{ ios: 'info.circle', android: 'info', web: 'info' }}
        tintColor={colors.textMuted}
        size={16}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: {
    opacity: 0.6,
  },
});
