import { defineConfig, devices } from '@playwright/test'
import base from './playwright.config'

// Speed and capacity, run on request: `npm run test:performance` after building.
export default defineConfig(base, {
  testDir: './performance',
  testMatch: '**/*.perf.ts',
  timeout: 300_000,
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // Accepted by the browser itself. Playwright's own way of ignoring the test
        // certificate makes some files fail on a slowed connection.
        launchOptions: { args: ['--ignore-certificate-errors'] },
      },
    },
  ],
})
