// WebdriverIO + Appium config for the craps roll tracker's native app. A comparison suite for
// ../mobilewright (see AGENTS.md). The full list of options: https://webdriver.io/docs/configuration
import { SevereServiceError } from 'webdriverio';
import { appId, isIos } from './test/utils/platform.js';

/** Stops the run with a hint when a device variable is missing. */
function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set. Set it to the test device (see README.md).`);
  }
  return value;
}

function capabilities(): WebdriverIO.Capabilities {
  if (isIos) {
    const udid = requireEnv('IOS_SIMULATOR_NAME');
    // Never drive the owner's manual-testing simulator.
    if (process.env.IOS_MANUAL_NAME && process.env.IOS_MANUAL_NAME === udid) {
      throw new Error('IOS_SIMULATOR_NAME is the manual-testing simulator (IOS_MANUAL_NAME). Use the test simulator.');
    }
    return {
      platformName: 'iOS',
      'appium:automationName': 'XCUITest',
      'appium:udid': udid,
      'appium:bundleId': appId,
      // Use the installed dev build as it is: no reinstall, no reset by Appium.
      'appium:noReset': true,
      // The first session on a simulator builds WebDriverAgent, which takes minutes.
      'appium:wdaLaunchTimeout': 300_000,
      // Keys per minute. The default, 60, dropped letters in the session name.
      'appium:maxTypingFrequency': 30,
      'appium:newCommandTimeout': 300,
    };
  }
  return {
    platformName: 'Android',
    'appium:automationName': 'UiAutomator2',
    // Attaches to this AVD when it is running; boots it (without wiping) when it is not.
    'appium:avd': requireEnv('ANDROID_AVD_NAME'),
    'appium:appPackage': appId,
    'appium:appActivity': '.MainActivity',
    'appium:noReset': true,
    'appium:newCommandTimeout': 300,
  };
}

export const config: WebdriverIO.Config = {
  runner: 'local',
  tsConfigPath: './test/tsconfig.json',
  port: 4723,
  specs: ['./test/specs/**/*.e2e.ts'],
  // One device, one session at a time.
  maxInstances: 1,
  capabilities: [capabilities()],
  logLevel: 'warn',
  bail: 0,
  waitforTimeout: 10_000,
  connectionRetryTimeout: 300_000,
  connectionRetryCount: 1,
  // Starts the Appium server from node_modules for the run, with the drivers in package.json.
  services: [['appium', { args: { relaxedSecurity: true }, logPath: './logs' }]],
  framework: 'jasmine',
  reporters: ['spec', ['allure', { outputDir: 'allure-results' }]],
  jasmineOpts: {
    defaultTimeoutInterval: 180_000,
  },

  // Checks Metro before Appium opens the app, so a missing Metro stops the run here instead of on the
  // app's red "Unable to load script" screen. The npm test:* scripts start Metro when 8081 is free.
  onPrepare: async function () {
    const metroUp = await fetch('http://localhost:8081/status').then(
      (res) => res.ok,
      () => false,
    );
    if (!metroUp) {
      throw new SevereServiceError(
        'Metro is not running on port 8081. Use npm run test:android or test:ios (they start it), or run npm start from the repo root.',
      );
    }
  },

  // Fails fast with a fix hint when the app isn't installed.
  before: async function () {
    if (!(await driver.isAppInstalled(appId))) {
      const build = isIos
        ? 'npx expo run:ios --no-bundler --device "$IOS_SIMULATOR_NAME"'
        : 'npx expo run:android -d "$ANDROID_AVD_NAME"';
      throw new Error(`${appId} is not installed on the device. From the repo root, run: ${build}`);
    }
  },

  afterTest: async function (_test, _context, { passed }) {
    if (!passed) {
      await browser.takeScreenshot();
    }
  },
};
