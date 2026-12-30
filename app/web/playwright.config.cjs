const { createRequire } = require('node:module');
const path = require('node:path');
const fromTools = createRequire(path.join(process.env.ASEC_WEB_TOOLCHAIN || __dirname, 'package.json'));
const { defineConfig, devices } = fromTools('@playwright/test');
const baseURL = `http://localhost:${process.env.ASEC_WEB_TEST_PORT || 8767}`;

module.exports = defineConfig({
  testDir: './tests',
  workers: 1,
  timeout: 60_000,
  use: { baseURL },
  outputDir: './test-results',
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit', use: { ...devices['iPhone 13'], defaultBrowserType: 'webkit' } },
  ],
  webServer: {
    command: 'node tests/preview.cjs',
    url: `${baseURL}/app/`,
    reuseExistingServer: false,
  },
});
