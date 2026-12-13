import { defineConfig } from '@playwright/test';
if (
  !process.env.TEST_MONGODB_URI ||
  !/^flowlab(?:_[a-z0-9]+)*_test$/.test(
    process.env.TEST_MONGODB_URI.split('?')[0].split('/').at(-1),
  )
)
  throw new Error('E2E requires TEST_MONGODB_URI pointing to a disposable flowlab*_test database.');
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 60000,
  expect: { timeout: 10000 },
  use: { baseURL: 'http://localhost:5173', channel: 'chromium', trace: 'retain-on-failure' },
  webServer: [
    {
      command: 'node server/src/scripts/e2e-server.js',
      url: 'http://localhost:5000/api/v1/health/live',
      reuseExistingServer: false,
      timeout: 30000,
    },
    {
      command: 'npm run dev -w client',
      url: 'http://localhost:5173',
      reuseExistingServer: false,
      timeout: 30000,
    },
  ],
});
