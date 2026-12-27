import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test as base, expect } from '@mobilewright/test';
import { isIos } from '../platform';

// The folders iOS gives every app. mobilecli's clear on an iOS simulator empties the data container
// and leaves some out, and the debug app can't save its downloaded JS bundle without tmp, so it
// opens on a red "ReactNativeDevBundle.js doesn't exist" screen.
const IOS_APP_FOLDERS = ['Documents', 'Library/Caches', 'Library/Preferences', 'Library/Application Support', 'tmp'];

function restoreIosAppFolders(bundleId: string): void {
  // The config has already checked this is the test simulator, never IOS_MANUAL_NAME.
  const udid = process.env.IOS_SIMULATOR_NAME!;
  const data = execFileSync('xcrun', ['simctl', 'get_app_container', udid, bundleId, 'data'], {
    encoding: 'utf8',
  }).trim();
  for (const folder of IOS_APP_FOLDERS) mkdirSync(join(data, folder), { recursive: true });
}

// How long a freshly launched debug app may take to draw its first screen. Each launch loads the whole JS
// bundle from Metro, and on a busy emulator that took up to 19 s, close to the 20 s CI action timeout.
const FIRST_SCREEN_MS = 60_000;

export const test = base.extend<{ preflight: void; launchClean: () => Promise<void> }>({
  // On iOS, app.clearData() also puts back the folders the app needs to start (see above).
  app: async ({ app }, use) => {
    if (isIos) {
      const clearData = app.clearData.bind(app);
      app.clearData = async () => {
        await clearData();
        restoreIosAppFolders(app.bundleId);
      };
    }
    await use(app);
  },
  // Runs before every test. Fails fast with a fix hint when the app isn't installed or Metro isn't running.
  preflight: [
    async ({ device, app }, use) => {
      const apps = await device.listApps();
      if (!apps.some((a) => a.bundleId === app.bundleId)) {
        const build = isIos
          ? 'npx expo run:ios --no-bundler --device "$IOS_SIMULATOR_NAME"'
          : 'npx expo run:android -d "$ANDROID_AVD_NAME"';
        throw new Error(`${app.bundleId} is not installed on the device. From the repo root, run: ${build}`);
      }

      const metroUp = await fetch('http://localhost:8081/status').then(
        (res) => res.ok,
        () => false,
      );
      if (!metroUp) {
        throw new Error('Metro is not running on port 8081. From the repo root, run: npm start');
      }

      await use();
    },
    { auto: true },
  ],
  // Clears the app's data, launches it and waits for its first screen (the tab bar's Sessions label), so a
  // slow launch fails here with a clear message instead of as a missing element in the test's first step.
  // The time to first screen is added to the report as a "launch" annotation.
  launchClean: async ({ app, device, screen }, use, testInfo) => {
    await use(async () => {
      await app.clearData();
      const start = Date.now();
      await device.launchApp(app.bundleId);
      try {
        await screen
          .getByLabel('Sessions', { exact: true })
          .last()
          .waitFor({ state: 'visible', timeout: FIRST_SCREEN_MS });
      } catch {
        throw new Error(
          `The app did not draw its first screen within ${FIRST_SCREEN_MS / 1000} s of launch (black screen).`,
        );
      }
      testInfo.annotations.push({
        type: 'launch',
        description: `${((Date.now() - start) / 1000).toFixed(1)} s to first screen`,
      });
    });
  },
});

export { expect };
