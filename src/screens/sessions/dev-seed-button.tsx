import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text } from 'react-native';

import { notifyDbChanged } from '@/db/change-events';
import { colors, spacing } from '@/theme/tokens';

/**
 * Dev builds only: loads the BoneTracker sample sessions for manual testing.
 * Render it behind `__DEV__`.
 */
export function DevSeedButton({ onSeeded }: { onSeeded: () => void }) {
  const db = useSQLiteContext();
  const [busy, setBusy] = useState(false);

  const load = async () => {
    if (!__DEV__ || busy) return;
    setBusy(true);
    try {
      // Imported on press, inside the dev guard, so release bundles never include the sample rolls.
      const { seedSampleSessions } = await import('@/db/dev-seed');
      const result = await seedSampleSessions(db);
      notifyDbChanged();
      onSeeded();
      Alert.alert(
        'Sample sessions',
        result.added.length > 0
          ? `Added ${result.added.length} sample sessions.`
          : 'The sample sessions are already loaded.',
      );
    } catch (err) {
      Alert.alert('Could not load samples', err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: busy }}
      disabled={busy}
      onPress={load}
      style={styles.button}>
      <Text style={styles.label}>{busy ? 'Loading samples…' : 'Load sample sessions (dev only)'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    paddingVertical: spacing.md,
  },
  label: {
    color: colors.textMuted,
    fontSize: 13,
    textDecorationLine: 'underline',
  },
});
