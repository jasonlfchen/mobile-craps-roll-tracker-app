import Constants from 'expo-constants';
import { StyleSheet, Text } from 'react-native';

import { colors, spacing, typography } from '@/theme/tokens';

type AppVersionProps = {
  /** Defaults to app.json's `expo.version`, embedded at build time or served by the dev server. */
  version?: string | null;
};

/** A small muted "Version x.y.z" line, so screenshots and bug reports show which build they came from. */
export function AppVersion({ version = Constants.expoConfig?.version }: AppVersionProps) {
  if (!version) return null;
  return (
    <Text style={styles.text} accessibilityLabel={`App version ${version}`}>
      Version {version}
    </Text>
  );
}

const styles = StyleSheet.create({
  text: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: 'center',
    paddingVertical: spacing.lg,
  },
});
