/** Which platform this run targets: `WDIO_PLATFORM=ios`, or Android by default. */
export const isIos = process.env.WDIO_PLATFORM === 'ios';

/** The app's package (Android) or bundle id (iOS), from the repo-root app.json. */
export const appId = isIos ? 'com.anonymous.craps-roll-tracker' : 'com.anonymous.crapsrolltracker';
