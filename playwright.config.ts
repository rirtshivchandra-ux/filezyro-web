import { defineConfig, devices } from '@playwright/test';

// The API is a separate project. Tests for server-assisted tools (image/passport/signature) need it running on
// http://127.0.0.1:3001 (start it from filezyro-backend with `pnpm start`). Browser-only tools work without it.
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  fullyParallel: false,
  retries: process.env['CI'] ? 2 : 0,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:4200', trace: 'on-first-retry' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node scripts/serve-static.mjs',
    url: 'http://localhost:4200',
    env: { PORT: '4200', API_INTERNAL_URL: process.env['API_INTERNAL_URL'] ?? 'http://127.0.0.1:3001' },
    reuseExistingServer: !process.env['CI'],
    timeout: 30_000,
  },
});
