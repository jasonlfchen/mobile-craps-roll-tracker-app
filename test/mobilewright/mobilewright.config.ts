import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'mobilewright';
import { isIos } from './src/platform';

// Read the package id and bundle id from the root app.json so they stay in one place.
const appJson = JSON.parse(readFileSync(resolve(__dirname, '../../app.json'), 'utf8'));

// The device to test on, set per machine (see README). Required: without it, Mobilewright would
// accept any running emulator or simulator, including one reserved for manual testing.
function iosDevice() {
  const udid = process.env.IOS_SIMULATOR_NAME;
  if (!udid) {
    throw new Error('Set IOS_SIMULATOR_NAME to the UDID of the simulator to test on (xcrun simctl list devices)');
  }
  if (udid === process.env.IOS_MANUAL_NAME) {
    throw new Error('IOS_SIMULATOR_NAME is the manual-testing simulator (IOS_MANUAL_NAME). Use a separate one.');
  }
  // The simulator's UDID is the device id Mobilewright reports for it.
  return {
    platform: 'ios' as const,
    deviceType: 'simulator' as const,
    deviceId: udid,
    bundleId: appJson.expo.ios.bundleIdentifier,
  };
}

function androidDevice() {
  const avdName = process.env.ANDROID_AVD_NAME;
  if (!avdName) {
    throw new Error('Set ANDROID_AVD_NAME to the emulator to test on, e.g. export ANDROID_AVD_NAME="Pixel_9_API_35"');
  }
  // The AVD name is the device id that mobile-mcp and Mobilewright report for an emulator.
  return {
    platform: 'android' as const,
    deviceType: 'emulator' as const,
    deviceId: avdName,
    bundleId: appJson.expo.android.package,
  };
}

// CI's emulator draws in software, so the debug app takes several seconds to show its first screen.
// Locally the default waits stand.
const ci = !!process.env.CI;
const CI_WAIT_MS = 20_000;

// The time limit for one test, in CI and for iOS everywhere. Some iOS tests pass in 38 to 44 s, so the
// default 30 s stops them partway. Android keeps that default locally.
const TEST_LIMIT_MS = 90_000;

export default defineConfig({
  testDir: './tests',
  ...(isIos ? iosDevice() : androidDevice()),
  // In CI, also print each test as it finishes: the HTML report only appears at the end, so a run
  // that hits the job's time limit otherwise shows nothing after "Running N tests".
  reporter: ci ? [['list'], ['html', { open: 'never' }]] : [['html', { open: 'never' }]],
  ...((ci || isIos) && { timeout: TEST_LIMIT_MS }),
  ...(ci && {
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
