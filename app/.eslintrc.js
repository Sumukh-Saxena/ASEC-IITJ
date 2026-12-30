module.exports = {
  root: true,
  extends: '@react-native',
  ignorePatterns: ['web/dist/', 'web/test-results/', 'web/playwright-report/'],
  overrides: [
    {
      files: ['web/**/*.js', 'web/**/*.jsx'],
      env: { browser: true },
    },
    {
      files: ['web/sw.js'],
      env: { serviceworker: true },
      globals: { __ASEC_VERSION__: 'readonly', __ASEC_SHELL__: 'readonly', __ASEC_ASSETS__: 'readonly' },
    },
  ],
};
