import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { type Browser, chromium, expect } from '@playwright/test'
import { type Event, stats } from '../server/passport.ts'
import { examples } from '../server/service.ts'

// Opt in with pnpm test:live. Keep external availability and quota out of CI.
const baseURL = 'http://127.0.0.1:4316'

async function search(browser: Browser, input: string, path: string) {
  const page = await browser.newPage({ baseURL, reducedMotion: 'reduce' })
  try {
    await page.goto('/')
    await page.getByRole('textbox', { name: /GitHub username/ }).fill(input)
    const pending = page.waitForResponse(`${baseURL}/api/scan${path}`, { timeout: 95_000 })
    await page.getByRole('button', { name: 'Trace code' }).click()
    const response = await pending
    assert.ok(response.ok())
    const events: Event[] = (await response.text())
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
    const final = events.at(-1)
    if (final?.type === 'error') throw new Error([final.issue, final.retryAt].filter(Boolean).join(' '))
    assert.equal(final?.type, 'result')
    const p = final.report
    assert.equal(p.path, path)
    if (!p.cached) assert.ok(events.some((event) => event.type === 'progress'))
    assert.ok(!p.issues.includes('rate-limit') && !p.issues.includes('timeout'), p.issues.join(', '))
    await expect(page.locator('.document h1')).toHaveText(`@${p.author}`)
    const counts = stats(p)
    await expect(page.locator('.metrics b').last()).toHaveText(String(counts.projects))
    if (p.routes.some((route) => route.locks.length)) {
      await expect(page.locator('.evidence')).toBeVisible()
      await page.getByRole('button', { name: 'Share passport' }).click()
      await expect(page.locator('.preview img')).toHaveJSProperty('naturalWidth', 1200)
      await page.getByRole('button', { name: 'GitHub README' }).click()
      await expect(page.locator('.preview img')).toHaveJSProperty('naturalWidth', 800)
      const markdown = await page.getByLabel('Markdown', { exact: true }).inputValue()
      const shared = /\]\((https?:\/\/[^)]+)\)$/.exec(markdown)?.[1]
      assert.ok(shared && new URL(shared).origin === baseURL)
      const independent = await browser.newPage()
      try {
        await independent.goto(shared)
        await expect(independent.locator('.document h1')).toHaveText(`@${p.author}`)
        await expect(independent.locator('.evidence')).toContainText(p.routes[0].locks[0].repo)
      } finally {
        await independent.close()
      }
    }
    console.log(p.path, p.author, counts, p.cached ? 'cached' : 'live')
    return p
  } finally {
    await page.close()
  }
}

test('a live public PR, username and profile URL work from a fresh result cache', {
  timeout: 240000,
}, async (t) => {
  const path = '/pr/debug-js/debug/876'
  assert.ok(!examples.some((report) => report.path === path), 'Choose a PR outside the bundled reports')
  const cache = await mkdtemp(join(tmpdir(), 'pr-passport-live-'))
  const app = spawn(process.execPath, ['server/main.ts'], {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'inherit'],
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: '4316',
      PUBLIC_ORIGIN: baseURL,
      CACHE_DIR: cache,
      REPOSITORY_URL: '',
    },
  })
  const closed = once(app, 'exit')
  t.after(async () => {
    app.kill()
    await closed
    await rm(cache, { recursive: true, force: true, maxRetries: 3 })
  })
  await Promise.race([
    once(app.stdout, 'data'),
    closed.then(() => {
      throw new Error('Failed to start the live test server')
    }),
  ])
  const browser = await chromium.launch()
  try {
    const pr = await search(browser, 'https://github.com/debug-js/debug/pull/876', path)
    assert.ok(!pr.cached)
    assert.equal(pr.author, 'CommanderRoot')
    assert.equal(pr.pulls[0].state, 'merged')
    assert.ok(
      pr.routes.some((route) =>
        route.locks.some((lock) => lock.repo === 'vitejs/vite' && lock.ref === 'v6.0.0'),
      ),
    )
    const profile = await search(browser, 'calvintwr', '/u/calvintwr')
    assert.ok(!profile.cached)
    assert.equal(profile.author, 'calvintwr')
    assert.ok(
      profile.pulls.length > 0 &&
        profile.pulls.every((p) => p.author === profile.author && p.state === 'merged'),
    )
    const same = await search(browser, 'https://github.com/calvintwr', '/u/calvintwr')
    assert.equal(same.cached, true)
    assert.equal(same.checkedAt, profile.checkedAt)
  } finally {
    await browser.close()
  }
})
