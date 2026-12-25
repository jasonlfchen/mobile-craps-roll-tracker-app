import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { driver } from '@wdio/globals';

import { appId, isIos } from './platform.js';

// The folders iOS gives every app. Clearing a simulator app's data empties its data container, and
// the debug app can't save its downloaded JS bundle without tmp, so it would open on a red
// "ReactNativeDevBundle.js doesn't exist" screen. (Same fix as ../mobilewright/src/fixtures/base.ts.)
const IOS_APP_FOLDERS = ['Documents', 'Library/Caches', 'Library/Preferences', 'Library/Application Support', 'tmp'];

function restoreIosAppFolders(): void {
  // The config has already checked that this is the test simulator, never IOS_MANUAL_NAME.
  const udid = process.env.IOS_SIMULATOR_NAME!;
  const data = execFileSync('xcrun', ['simctl', 'get_app_container', udid, appId, 'data'], {
    encoding: 'utf8',
  }).trim();
  for (const folder of IOS_APP_FOLDERS) mkdirSync(join(data, folder), { recursive: true });
}

/**
 * Clean state: stops the app, clears its data (only the app's, never the whole device) and starts
 * it again, so it opens on Sessions with no sessions.
 */
export async function launchClean(): Promise<void> {
  await driver.terminateApp(appId);
  if (isIos) {
    await driver.execute('mobile: clearApp', { bundleId: appId });
    restoreIosAppFolders();
  } else {
    await driver.execute('mobile: clearApp', { appId });
  }
  await driver.activateApp(appId);
}
