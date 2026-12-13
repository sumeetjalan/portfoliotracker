import { defineConfig } from '@playwright/test';

const API = 4100;
const WEB = 5174;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${WEB}`,
    channel: 'chrome', // uses installed Google Chrome; no browser download needed
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: [
    { command: 'node ../server/scripts/e2e-stack.mjs', url: `http://localhost:${API}/healthz`, reuseExistingServer: !process.env.CI, timeout: 120_000, env: { PORT: String(API) } },
    { command: `npm --prefix ../client run dev -- --port ${WEB} --strictPort`, url: `http://localhost:${WEB}`, reuseExistingServer: !process.env.CI, timeout: 60_000, env: { API_TARGET: `http://localhost:${API}` } },
  ],
});
