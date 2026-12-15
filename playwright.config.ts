import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  timeout: 90_000,
  use: {
    browserName: 'chromium',
    launchOptions: process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
    baseURL: 'http://127.0.0.1:4198',
    viewport: {width:1440,height:900},
    screenshot: 'only-on-failure',
  },
  webServer: {
    reuseExistingServer: process.env.PLAYWRIGHT_REUSE_SERVER === '1',
    command: 'pnpm preview --host 127.0.0.1 --port 4198 --strictPort',
    url: 'http://127.0.0.1:4198',
  },
});
