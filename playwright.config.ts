import { defineConfig, devices } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4317'
export default defineConfig({
  testDir: './tests/browser',
  use: { baseURL, trace: 'retain-on-failure' },
  workers: 2,
  timeout: 25000,
  reporter: 'list',
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1360, height: 900 } } },
    { name: 'mobile', use: { ...devices['iPhone 13'], locale: 'zh-CN', reducedMotion: 'reduce' } },
  ],
  webServer: {
    command: 'node server/main.ts',
    url: `${baseURL}/healthz`,
    env: {
      HOST: '127.0.0.1',
      PORT: '4317',
      PUBLIC_ORIGIN: baseURL,
      CACHE_DIR: '.work/test-cache',
      GITHUB_TOKEN: '',
    },
    timeout: 25000,
  },
})
