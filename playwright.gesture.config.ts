import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4186/gesture-lab/';
export default defineConfig({
  testDir: 'tests/gesture-browser',
  outputDir: 'test-results/gesture-browser',
  workers: 1,
  use: {
    baseURL,
    channel: process.env.PW_CHANNEL ?? 'chromium',
    launchOptions: { args: ['--enable-unsafe-swiftshader', '--use-fake-device-for-media-stream'] },
  },
  webServer: { command: 'npm run dev -- --host 127.0.0.1 --port 4186 --strictPort', url: baseURL },
});
