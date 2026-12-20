import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

for (const file of [path.join(__dirname, '.env'), path.join(__dirname, '..', '.env')]) {
  try {
    process.loadEnvFile(file);
  } catch {
    // Missing file: values may come from the other file or from user environment variables.
  }
}

const baseURL = (process.env.BASE_URL ?? 'https://lgds-dev.xceloretech.com').replace(/\/+$/, '');

// Test targets confirmed in xl-aindlc/environments.json. Anything else is refused.
const ALLOWED_HOSTS = ['lgds-dev.xceloretech.com', 'localhost', '127.0.0.1'];
const host = new URL(baseURL).hostname;
if (!ALLOWED_HOSTS.includes(host)) {
  throw new Error(`BASE_URL host ${host} is not a confirmed test environment. Allowed: ${ALLOWED_HOSTS.join(', ')}`);
}

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    // Dev's sign-in page can take over 30 s when every role signs in at once; loginAs itself waits up to 60 s.
    { name: 'setup', testMatch: /auth\.setup\.ts/, timeout: 90_000 },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['setup'],
    },
  ],
});
