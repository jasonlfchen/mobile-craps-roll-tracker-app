import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'mobilewright';

// The emulator to test on, set per machine (see README). Required: without it, Mobilewright would
// accept any online emulator, including one reserved for manual testing.
const avdName = process.env.ANDROID_AVD_NAME;
if (!avdName) {
  throw new Error('Set ANDROID_AVD_NAME to the emulator to test on, e.g. export ANDROID_AVD_NAME="Pixel_9_API_35"');
}

// Read the package id from the root app.json so it stays in one place.
const appJson = JSON.parse(readFileSync(resolve(__dirname, '../../app.json'), 'utf8'));

export default defineConfig({
  testDir: './tests',
  platform: 'android',
  deviceType: 'emulator',
  // The AVD name is the device id that mobile-mcp and Mobilewright report for an emulator.
  deviceId: avdName,
  bundleId: appJson.expo.android.package,
  reporter: [['html', { open: 'never' }]],
});
