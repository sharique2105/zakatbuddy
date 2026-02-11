import { defineConfig } from '@playwright/test';

const runId = process.env.PLAYWRIGHT_RUN_ID || 'latest';

export default defineConfig({
  testDir: './tests',
  timeout: 30000,
  expect: { timeout: 5000 },
  fullyParallel: false,
  retries: 0,
  workers: 1,
  outputDir: `tests/results/${runId}`,
  reporter: [
    ['list'],
    ['html', { outputFolder: `tests/reports/${runId}`, open: 'never' }],
  ],
  use: {
    baseURL: 'http://localhost:5173',
    headless: true,
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
  ],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env.CI,
    timeout: 15000,
  },
});
