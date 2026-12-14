import { test as base, expect } from '@mobilewright/test';

export const test = base.extend<{ preflight: void }>({
  // Runs before every test. Fails fast with a fix hint when the app isn't installed or Metro isn't running.
  preflight: [
    async ({ device, app }, use) => {
      const apps = await device.listApps();
      if (!apps.some((a) => a.bundleId === app.bundleId)) {
        throw new Error(
          `${app.bundleId} is not installed on the device. From the repo root, run: npx expo run:android -d "$ANDROID_AVD_NAME"`,
        );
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
});

export { expect };
