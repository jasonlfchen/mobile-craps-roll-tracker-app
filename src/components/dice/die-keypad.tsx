import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { DieFace, type DieTone } from '@/components/dice/die-face';
import { FACES, type Face } from '@/domain/dice';
import { spacing } from '@/theme/tokens';

type DieKeypadProps = {
  onSelect: (face: Face) => void;
  /** Face currently pending (e.g. the left die while choosing the right). */
  highlighted?: Face | null;
  disabled?: boolean;
  tone?: DieTone;
};

const COLUMNS = 3;
const MAX_KEY_SIZE = 96;

/** Six large die-face keys in a 3x2 grid. Sized from the window width so it fits any phone. */
export function DieKeypad({ onSelect, highlighted = null, disabled = false, tone = 'dark' }: DieKeypadProps) {
  const { width } = useWindowDimensions();
  const padding = spacing.lg;
  const gap = spacing.md;
  const available = width - padding * 2 - gap * (COLUMNS - 1);
  const keySize = Math.min(Math.floor(available / COLUMNS), MAX_KEY_SIZE);

  return (
    <View style={[styles.grid, { gap, paddingHorizontal: padding }]}>
      {FACES.map((face) => (
        <View key={face} style={styles.keyWrapper}>
          <DieFace
            face={face}
            size={keySize}
            tone={tone}
            selected={highlighted === face}
            disabled={disabled}
            onPress={() => onSelect(face)}
            accessibilityLabel={`Die face ${face}`}
          />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  keyWrapper: {
    alignItems: 'center',
  },
});
