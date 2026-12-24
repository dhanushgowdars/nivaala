import { defineConfig } from '@playwright/test';

const url = process.env.E2E_DATABASE_URL ?? 'postgresql://postgres@127.0.0.1:5432/nivaala_e2e';
/** Chrome by default. E2E_BROWSER=firefox or webkit runs the same tests there, after `npx playwright install firefox webkit`. */
const browser = process.env.E2E_BROWSER as 'firefox' | 'webkit' | undefined;
/** Another port and database let two browsers run side by side. */
const port = process.env.E2E_PORT ?? '3200';
/** Run `npm run build` first. These tests use the compiled product, a disposable local database and a scripted model. */
export default defineConfig({
  testDir: 'e2e', outputDir: `../test-results/${port}`, fullyParallel: true, workers: 4, timeout: 40_000, expect: { timeout: 8000 },
  reporter: [['line']], forbidOnly: !!process.env.CI,
  use: { baseURL: `http://127.0.0.1:${port}`, browserName: browser ?? 'chromium', channel: browser || process.env.CI ? undefined : 'chrome', trace: 'retain-on-failure', viewport: { width: 1440, height: 900 } },
  // The outage test turns the shared scripted model off, so it runs after everything else.
  projects: [{ name: 'journeys', testIgnore: /outage/ }, { name: 'outage', testMatch: /outage/, dependencies: ['journeys'] }],
  webServer: { command: 'node --import tsx web/e2e/server.mjs', cwd: '..', url: `http://127.0.0.1:${port}/health`, env: { DATABASE_URL: url, PORT: port }, reuseExistingServer: false }
});
