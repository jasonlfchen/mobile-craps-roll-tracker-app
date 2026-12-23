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

// CI's emulator draws in software, so the debug app takes several seconds to show its first screen.
// Locally the defaults stand.
const ci = !!process.env.CI;
const CI_WAIT_MS = 20_000;

export default defineConfig({
  testDir: './tests',
  platform: 'android',
  deviceType: 'emulator',
  // The AVD name is the device id that mobile-mcp and Mobilewright report for an emulator.
  deviceId: avdName,
  bundleId: appJson.expo.android.package,
  reporter: [['html', { open: 'never' }]],
  ...(ci && {
    timeout: 90_000,
    expect: { timeout: CI_WAIT_MS },
    use: { actionTimeout: CI_WAIT_MS },
    // The screen's accessibility tree in the report, since CI failures can't be looked at live.
    viewTree: 'on-failure' as const,
    // While the slow emulator is busy (seeding the sample sessions), the device's UI dump can come
    // back empty, and mobilecli 1.1.0 throws on it ("reading 'map'"). One retry absorbs that; the
    // report still marks such a test as flaky.
    retries: 1,
  }),
});
