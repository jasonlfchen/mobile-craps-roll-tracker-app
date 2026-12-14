import { defineConfig } from 'mobilewright';

export default defineConfig({
  testDir: "./tests",
  platform: "android",
  deviceType: 'emulator',
  deviceName: /Pixel[ _]9([ _]Pro)?[ _]API[ _]35/,
  bundleId: 'com.anonymous.crapsrolltracker',
  reporter: [['html', { open: 'never' }]],
});
