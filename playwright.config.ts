import { defineConfig, devices } from '@playwright/test';

const PORT = 3210;

// Seam 2: a few end-to-end tests that check wiring and the step budget on a tablet-sized screen.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  // The counter's board fills from the tablet's local database, which takes a few seconds on a cold dev server (CI).
  expect: { timeout: 15_000 },
  use: {
    ...devices['iPad (gen 7) landscape'],
    browserName: 'chromium',
    // Locally, use the installed Chrome; CI installs Playwright's Chromium.
    channel: process.env.CI ? undefined : 'chrome',
    baseURL: `http://localhost:${PORT}`,
    storageState: 'e2e/.auth/device.json',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `npx tsx scripts/seed-e2e.ts && npx next dev -p ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    timeout: 180_000,
    reuseExistingServer: false,
    env: {
      DATABASE_URL: 'pglite:./.pglite-e2e',
      BETTER_AUTH_URL: `http://localhost:${PORT}`,
      BETTER_AUTH_SECRET: 'e2e-only-secret-not-used-anywhere-else-0123456789',
      NEXT_DIST_DIR: '.next-e2e',
    },
  },
});
