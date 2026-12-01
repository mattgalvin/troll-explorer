import { defineConfig, devices } from '@playwright/test'

const ORIGIN = 'https://localhost:4600'

// The end-to-end tests: `npm run build && npm run build:site`, then `npm run test:e2e`.
export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  // One server and one database, so the steps follow one another
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: {
    baseURL: ORIGIN,
    // The test server makes its own certificate
    ignoreHTTPSErrors: true,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: devices['Desktop Chrome'] }],
  webServer: {
    command: 'uv run python -m tests.e2e.server',
    cwd: '../backend',
    url: `${ORIGIN}/api/health`,
    ignoreHTTPSErrors: true,
    reuseExistingServer: false,
    // An interrupt, rather than being killed, lets the server remove its temporary folder
    gracefulShutdown: { signal: 'SIGINT', timeout: 5000 },
  },
})
