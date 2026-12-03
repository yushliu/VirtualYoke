import { defineConfig } from '@playwright/test';
const baseURL = 'http://127.0.0.1:4196/gestureflight/';
export default defineConfig({
  testDir: 'tests/ai-flight',
  outputDir: 'test-results/ai-flight',
  workers: 1,
  use: {
    baseURL,
    channel: process.env.PW_CHANNEL ?? 'chromium',
    launchOptions: { args: ['--enable-unsafe-swiftshader', '--use-fake-device-for-media-stream'] },
  },
  webServer: {
    command:
      'npm run preview -- --host 127.0.0.1 --port 4196 --strictPort --bypass-lock --base /gestureflight/',
    url: baseURL,
  },
});
