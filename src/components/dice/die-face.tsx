import { Image, type ImageSource } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';

import type { Face } from '@/domain/dice';
import { colors } from '@/theme/tokens';

/** Face artwork. Metro needs literal require() calls, so the map is spelled out. */
const FACE_IMAGES: Record<Face, ImageSource> = {
  1: require('../../../assets/images/dice/1-dice-face.png'),
  2: require('../../../assets/images/dice/2-dice-face.png'),
  3: require('../../../assets/images/dice/3-dice-face.png'),
  4: require('../../../assets/images/dice/4-dice-face.png'),
  5: require('../../../assets/images/dice/5-dice-face.png'),
  6: require('../../../assets/images/dice/6-dice-face.png'),
};

export type DieTone = 'lavender' | 'peach' | 'dark';

/** Tone only sets the selected-ring colour, so left and right dice stay distinct. */
const SELECTED_RING: Record<DieTone, string> = {
  lavender: colors.lavender,
  peach: colors.peach,
  dark: colors.text,
};

type DieFaceProps = {
  /** Null renders an empty die (nothing chosen yet). */
  face: Face | null;
  size?: number;
  tone?: DieTone;
  selected?: boolean;
  disabled?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
};

/** A die shown with its face artwork. Presses are optional, so it doubles as a display and a button. */
export function DieFace({
  face,
  size = 56,
  tone = 'dark',
  selected = false,
  disabled = false,
  onPress,
  accessibilityLabel,
}: DieFaceProps) {
  const radius = size * 0.2;
  const ring = Math.max(1, size * 0.03) * 2;

  const body = (
    <View
      style={[
        styles.frame,
        {
          width: size,
          height: size,
          borderRadius: radius,
          // Reserve the ring width even when unselected so the layout never shifts.
          borderWidth: ring,
          borderColor: selected ? SELECTED_RING[tone] : 'transparent',
        },
        disabled && styles.disabled,
      ]}>
      {face ? (
        <Image source={FACE_IMAGES[face]} style={styles.image} contentFit="contain" />
      ) : (
        <View style={[styles.empty, { borderRadius: radius, borderColor: colors.border }]} />
      )}
    </View>
  );

  if (!onPress) {
    return (
      // The image role makes iOS report it (a role-less element is "Other", which UI tests can't see).
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={accessibilityLabel ?? (face ? `Face ${face}` : 'No face')}>
        {body}
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? `Face ${face ?? ''}`}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [pressed && !disabled && styles.pressed]}>
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  frame: {
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  image: {
    flex: 1,
  },
  empty: {
    flex: 1,
    borderCurve: 'continuous',
    borderWidth: 1,
    backgroundColor: colors.surface,
  },
  disabled: {
    opacity: 0.25,
  },
  pressed: {
    opacity: 0.7,
    transform: [{ scale: 0.97 }],
  },
});
