import type { PropsWithChildren } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, radius, spacing } from '@/theme/tokens';

type SurfaceCardProps = PropsWithChildren<{
  style?: StyleProp<ViewStyle>;
  padded?: boolean;
  raised?: boolean;
}>;

/** Rounded dark panel used for grouped content. */
export function SurfaceCard({ children, style, padded = true, raised = false }: SurfaceCardProps) {
  return (
    <View
      style={[
        styles.base,
        raised && styles.raised,
        padded && styles.padded,
        style,
      ]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
  },
  raised: {
    backgroundColor: colors.surfaceRaised,
  },
  padded: {
    padding: spacing.lg,
  },
});
