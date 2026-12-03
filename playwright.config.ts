import { defineConfig, devices } from '@playwright/test';

// Smoke tests that load the built plugin (dist/) into Valve's real Deck UI bundle, served by
// harness/server.mjs. See docs/HARNESS.md. Run `pnpm build` first; `pnpm test:e2e` does both.
const port = Number(process.env.HARNESS_PORT ?? 5173);

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  timeout: 60_000,
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://127.0.0.1:${port}`,
    // The Deck's logical screen; the harness draws an 854×534 "screen" at the top left.
    viewport: { width: 854, height: 534 },
    deviceScaleFactor: 1.5,
    screenshot: 'only-on-failure',
    // Traces hold network response bodies, Valve's index.html and stylesheets included, so they
    // stay local. CI uploads its report on failure and must not carry Valve's assets.
    trace: process.env.CI ? 'off' : 'retain-on-failure',
  },
  webServer: {
    command: `node harness/server.mjs --port ${port}`,
    url: `http://127.0.0.1:${port}/__harness/`,
    reuseExistingServer: !process.env.CI,
    stderr: 'pipe',
  },
});
