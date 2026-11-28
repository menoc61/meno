import {defineConfig} from '@playwright/test';
const browserPath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;

export default defineConfig({
  testDir: './tests',
  workers: 1,
  use: {
    launchOptions: {
      ...(browserPath && browserPath !== 'playwright' ? { executablePath: browserPath } : {}),
      args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
    },
  },
});
