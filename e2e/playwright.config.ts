import { defineConfig } from '@playwright/test';

// Run against a running stack:  docker compose up -d --build   (web :3000, api :4000)
export default defineConfig({
  testDir: './tests',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: process.env.BASE_URL ?? 'http://127.0.0.1:3000',
    video: 'on',
    trace: 'retain-on-failure',
    viewport: { width: 1280, height: 760 },
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
