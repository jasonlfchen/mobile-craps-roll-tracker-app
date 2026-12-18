// Runs the scored recap eval. Not part of `npm test`: see the README in this folder.
module.exports = {
  rootDir: '../..',
  preset: 'jest-expo',
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  testMatch: ['<rootDir>/test/eval/**/*.eval.ts'],
  testTimeout: 1_800_000,
};
