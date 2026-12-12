import { readFileSync } from 'node:fs'
import { defineConfig, devices } from '@playwright/test'

const html = readFileSync('dist-pages/index.html', 'utf8')
const base = html.match(/src="([^"]*\/)theme\.js"/)?.[1]
if (!base) throw new Error('Build the static site with pnpm build:pages first')
const baseURL = `http://127.0.0.1:4318${base}`

export default defineConfig({
  testDir: './tests/pages',
  use: { baseURL, trace: 'retain-on-failure' },
  workers: 2,
  timeout: 30000,
  reporter: 'list',
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1360, height: 900 } } },
    { name: 'mobile', use: { ...devices['iPhone 13'], reducedMotion: 'reduce' } },
  ],
  webServer: { command: 'pnpm preview:pages', env: { PAGES_BASE: base }, url: baseURL, timeout: 25000 },
})
