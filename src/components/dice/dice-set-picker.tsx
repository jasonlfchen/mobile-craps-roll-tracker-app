import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { DieFace, type DieTone } from '@/components/dice/die-face';
import { FACES, type Face, opposite } from '@/domain/dice';
import { deriveDieFaces, validateOrientation } from '@/domain/dice-set';
import { colors, radius, spacing } from '@/theme/tokens';

/** Partially filled while the user is choosing. */
export type OrientationDraft = { top: Face | null; front: Face | null };

type DiceSetPickerProps = {
  label: string;
  value: OrientationDraft;
  onChange: (next: OrientationDraft) => void;
  tone?: DieTone;
};

/**
 * Picks a die's top face, then its front face. Front choices that would be the
 * same as or opposite the top are disabled, and a summary shows the derived left face.
 */
export function DiceSetPicker({ label, value, onChange, tone = 'dark' }: DiceSetPickerProps) {
  const error =
    value.top != null && value.front != null ? validateOrientation(value.top, value.front) : null;
  const derived =
    value.top != null && value.front != null && error == null
      ? deriveDieFaces({ top: value.top, front: value.front })
      : null;

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>

      <FaceRow caption="Top">
        {FACES.map((face) => (
          <DieFace
            key={`top-${face}`}
            face={face}
            size={42}
            tone={tone}
            selected={value.top === face}
            onPress={() => onChange({ top: face, front: value.front === face ? null : value.front })}
            accessibilityLabel={`${label} top face ${face}`}
          />
        ))}
      </FaceRow>

      <FaceRow caption="Front">
        {FACES.map((face) => {
          const blocked = value.top != null && (face === value.top || face === opposite(value.top));
          return (
            <DieFace
              key={`front-${face}`}
              face={face}
              size={42}
              tone={tone}
              selected={value.front === face}
              disabled={blocked || value.top == null}
              onPress={() => onChange({ ...value, front: face })}
              accessibilityLabel={`${label} front face ${face}`}
            />
          );
        })}
      </FaceRow>

      <View style={styles.summary}>
        {error ? (
          <Text style={styles.error}>{ERROR_TEXT[error]}</Text>
        ) : derived ? (
          <Text style={styles.summaryText}>
            Left face <Text style={styles.strong}>{derived.left}</Text> · Right face{' '}
            <Text style={styles.strong}>{derived.right}</Text>
          </Text>
        ) : (
          <Text style={styles.hint}>Choose a top face, then a front face.</Text>
        )}
      </View>
    </View>
  );
}

const ERROR_TEXT: Record<'same-face' | 'opposite-faces' | 'not-a-face', string> = {
  'same-face': 'Top and front must be different faces.',
  'opposite-faces': 'Top and front cannot be opposite faces.',
  'not-a-face': 'Pick faces 1 to 6.',
};

function FaceRow({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <View style={styles.row}>
      <Text style={styles.caption}>{caption}</Text>
      <View style={styles.faces}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    backgroundColor: colors.surface,
  },
  label: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '600',
  },
  row: {
    gap: spacing.xs,
  },
  caption: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '500',
  },
  faces: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  summary: {
    minHeight: 20,
    marginTop: spacing.xs,
  },
  summaryText: {
    color: colors.textMuted,
    fontSize: 14,
  },
  strong: {
    color: colors.text,
    fontWeight: '700',
  },
  hint: {
    color: colors.textMuted,
    fontSize: 14,
  },
  error: {
    color: colors.danger,
    fontSize: 14,
  },
});
