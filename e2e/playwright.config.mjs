// Playwright tests for Grout Control, the admin dashboard.
//
// "local": runs the real admin/server.mjs against a throwaway copy of the repo
//          (see support/sandbox.mjs), so saves, uploads and Ship never touch your files
//          or GitHub.
// "hosted": read-only smoke checks against the deployed dashboard. They never save.
import { defineConfig, devices } from '@playwright/test';
import { PORT } from './support/constants.mjs';

export default defineConfig({
  testDir: './tests',
  globalSetup: './support/global-setup.mjs',
  fullyParallel: false,
  workers: 1, // every local test shares one sandbox repo and one server
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }], ['github']] : [['list'], ['html', { open: 'never' }]],
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'local',
      testIgnore: /hosted\.spec\.mjs/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, baseURL: `http://127.0.0.1:${PORT}` },
    },
    {
      name: 'hosted',
      testMatch: /hosted\.spec\.mjs/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, baseURL: process.env.GC_HOSTED_URL || 'https://grout-control.vercel.app' },
    },
  ],
});
