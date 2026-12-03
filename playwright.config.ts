import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4173/gestureflight/';

export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  use: {
    baseURL,
    channel: process.env.PW_CHANNEL ?? 'chromium',
    launchOptions: {
      args: ['--enable-unsafe-swiftshader'],
      ignoreDefaultArgs: ['--disable-back-forward-cache'],
    },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort --bypass-lock --base /gestureflight/',
    url: baseURL,
    reuseExistingServer: false,
  },
});
