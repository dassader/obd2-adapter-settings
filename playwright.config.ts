import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  forbidOnly: true,
  use: {
    browserName: 'chromium',
    channel: process.env['CI'] === 'true' ? 'chromium' : 'chrome',
    hasTouch: true,
    isMobile: true,
    // Keep the browser and the sandboxed iframe at the same pixel density.
    deviceScaleFactor: 2,
    launchOptions: { args: ['--force-device-scale-factor=2'] },
    viewport: { width: 390, height: 780 },
  },
  webServer: {
    command:
      'vite preview --host 127.0.0.1 --port 5187 --strictPort --base /obd2-adapter-settings/',
    url: 'http://127.0.0.1:5187/obd2-adapter-settings/',
    reuseExistingServer: false,
  },
})
