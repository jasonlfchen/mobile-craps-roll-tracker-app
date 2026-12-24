// Which platform this run targets: `npm run test:ios` sets MOBILEWRIGHT_PLATFORM=ios, anything else is
// Android. Read here once so the config and fixtures agree. (Mobilewright's `platform` fixture is a
// per-test `use` option and stays undefined when the config sets the platform at the top level.)
export const isIos = process.env.MOBILEWRIGHT_PLATFORM === 'ios';
