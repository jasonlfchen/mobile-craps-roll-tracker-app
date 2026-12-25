import { Stack } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, type PropsWithChildren } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { DATABASE_NAME, migrateDatabase } from '@/db/migrations';
import { ErrorFallback } from '@/components/ui/error-fallback';
import { ActiveSessionProvider } from '@/providers/active-session-provider';
import { colors } from '@/theme/tokens';

SplashScreen.preventAutoHideAsync();

export const ErrorBoundary = ErrorFallback;

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SQLiteProvider databaseName={DATABASE_NAME} onInit={migrateDatabase}>
        <ActiveSessionProvider>
          <ReadyGate>
            <StatusBar style="light" />
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: colors.background },
              }}>
              <Stack.Screen name="(tabs)" />
              <Stack.Screen
                name="new-session"
                // Reuse the open form instead of pushing a second one when New is tapped twice quickly.
                dangerouslySingular
                options={{
                  presentation: 'modal',
                  headerShown: true,
                  title: 'New session',
                  headerTransparent: false,
                  headerStyle: { backgroundColor: colors.surface },
                  headerTintColor: colors.text,
                }}
              />
            </Stack>
          </ReadyGate>
        </ActiveSessionProvider>
      </SQLiteProvider>
    </GestureHandlerRootView>
  );
}

/** Mounts inside the provider, so the splash hides only once the database is migrated. */
function ReadyGate({ children }: PropsWithChildren) {
  useEffect(() => {
    SplashScreen.hideAsync();
  }, []);
  return children;
}
