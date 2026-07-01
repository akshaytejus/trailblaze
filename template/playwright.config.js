// Playwright config for the Trailblaze suite. Env-parametrized via e2e.config.json.
// The `blaze` CLI sets HEADED / E2E_SINGLE / E2E_BASE_URL before invoking this.
const { defineConfig } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, 'e2e.config.json'), 'utf8'));
const ENV = process.env.E2E_ENV || 'local';
const envCfg = cfg.envs[ENV] || cfg.envs.local;
const baseURL = process.env.E2E_BASE_URL || envCfg.baseURL;
if (!baseURL) throw new Error(`[trailblaze] No baseURL for env '${ENV}'. Pass --base-url or set it in e2e.config.json.`);

const headed = process.env.HEADED === '1';
const single = process.env.E2E_SINGLE === '1';
const slowMo = headed ? Number(process.env.E2E_SLOWMO || 600) : 0;
const outRoot = path.join(__dirname, '..', 'e2e-out');

module.exports = defineConfig({
  testDir: path.join(__dirname, 'specs'),
  outputDir: path.join(outRoot, 'test-results'),
  timeout: 60000,
  expect: { timeout: 15000 },
  fullyParallel: !single && !headed,
  workers: headed || single ? 1 : undefined,
  retries: ENV === 'local' ? 0 : 1,
  reporter: [
    ['list'],
    ['html', { outputFolder: path.join(outRoot, 'report'), open: 'never' }],
    ['json', { outputFile: path.join(outRoot, 'results.json') }],
  ],
  grepInvert: envCfg.readOnly ? /@mutates/ : undefined, // prod = read-only
  use: {
    baseURL,
    ignoreHTTPSErrors: true,
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
    screenshot: 'only-on-failure',
    actionTimeout: 20000,
    navigationTimeout: 90000,
    viewport: headed ? null : { width: 1440, height: 900 },
    launchOptions: { headless: !headed, slowMo, args: headed ? ['--start-maximized'] : [] },
  },
  projects: [{ name: 'chromium' }],
});
