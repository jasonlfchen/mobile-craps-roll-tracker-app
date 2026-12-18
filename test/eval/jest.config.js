// Runs the scored recap eval. Not part of `npm test`: see the README in this folder.
// Deliberately not the jest-expo preset: its setup replaces global fetch with a React Native
// stub, so the Anthropic SDK cannot reach the API. The eval only uses pure TypeScript, so a
// plain Node environment with the Expo Babel preset for transforms is enough.
module.exports = {
  rootDir: '../..',
  testEnvironment: 'node',
  transform: {
    '^.+\\.[jt]sx?$': ['babel-jest', { presets: ['babel-preset-expo'] }],
  },
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  testMatch: ['<rootDir>/test/eval/**/*.eval.ts'],
  testTimeout: 1_800_000,
};
