import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/static',
  outputDir: './test-results/static',
  fullyParallel: true,
  use: { baseURL: 'http://127.0.0.1:4183/flowthing/', headless: true },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4183 --strictPort',
    url: 'http://127.0.0.1:4183/flowthing/',
    reuseExistingServer: false,
  },
});
