import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { defineConfig } from '@playwright/test';

/**
 * `npm run gates:demo` (E08-M01-S04): the built demo, the very folder that is
 * published, opened in the three engines a browser is built on. It builds
 * nothing: `npm run demo` comes first. It is in none of the tiers, because it
 * needs browsers a checkout does not install
 * (`npx playwright install chromium firefox webkit`); continuous integration
 * runs it on every trigger.
 *
 * As in `playwright.config.js`, a focused case is an error and nothing is
 * retried.
 */

if (!existsSync(fileURLToPath(new URL('./dist-web/index.html', import.meta.url)))) {
  throw new Error('gates:demo: there is no dist-web/ to test; build it first with `npm run demo`');
}

export default defineConfig({
  testDir: './test/web',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  workers: 1,
  forbidOnly: true,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  outputDir: 'test-results',
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
});
