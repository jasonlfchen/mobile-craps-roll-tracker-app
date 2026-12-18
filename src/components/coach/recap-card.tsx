import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

import type { RecapState } from '@/hooks/use-coach-recap';
import { SurfaceCard } from '@/components/ui/surface-card';
import { colors, radius, spacing, typography } from '@/theme/tokens';

type RecapCardProps = {
  /** Shown before any recap is requested. */
  summary: string;
  /** Plain-language findings, from the engine. Empty when there is nothing to list. */
  lines: string[];
  state: RecapState;
  /** False when there are too few rolls to request a recap. */
  canRequest: boolean;
  onRequest: () => void;
};

/** The first card on the Dice Coach screen: local findings, then a model recap on request. */
export function RecapCard({ summary, lines, state, canRequest, onRequest }: RecapCardProps) {
  const loading = state.status === 'loading';
  const disabled = !canRequest || loading;

  return (
    <SurfaceCard style={styles.card}>
      <Text style={styles.heading}>Session recap</Text>
      <Text style={styles.summary}>{summary}</Text>

      {lines.map((line) => (
        <Text key={line} style={styles.line}>
          {line}
        </Text>
      ))}

      {state.status === 'ready' ? <Text style={styles.narration}>{state.narration}</Text> : null}
      {state.status === 'error' ? <Text style={styles.error}>{state.message}</Text> : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Get recap"
        accessibilityHint="Sends this session's findings, not your rolls, to the recap service"
        accessibilityState={{ disabled, busy: loading }}
        disabled={disabled}
        onPress={onRequest}
        style={({ pressed }) => [
          styles.button,
          disabled && styles.buttonDisabled,
          pressed && !disabled && styles.buttonPressed,
        ]}
      >
        {loading ? (
          <ActivityIndicator color={colors.textOnAccent} />
        ) : (
          <Text style={styles.buttonText}>{state.status === 'ready' ? 'Refresh recap' : 'Get recap'}</Text>
        )}
      </Pressable>

      <Text style={styles.caption}>Recaps are written by a model. Only the findings are sent, never your rolls.</Text>
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
  },
  heading: {
    ...typography.heading,
    color: colors.text,
  },
  summary: {
    ...typography.body,
    color: colors.text,
  },
  line: {
    ...typography.body,
    color: colors.textMuted,
  },
  narration: {
    ...typography.body,
    color: colors.text,
    marginTop: spacing.xs,
  },
  error: {
    ...typography.body,
    color: colors.danger,
  },
  button: {
    marginTop: spacing.xs,
    backgroundColor: colors.lavender,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    paddingVertical: spacing.md,
    alignItems: 'center',
    minHeight: 48,
    justifyContent: 'center',
  },
  buttonDisabled: {
    opacity: 0.4,
  },
  buttonPressed: {
    opacity: 0.8,
  },
  buttonText: {
    ...typography.heading,
    color: colors.textOnAccent,
  },
  caption: {
    ...typography.caption,
    color: colors.textMuted,
  },
});
