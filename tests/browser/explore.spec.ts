import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import type { Event, Route } from '../../server/passport.ts'

const first = '/pr/alexeyraspopov/picocolors/87'
const firstUrl = 'https://github.com/alexeyraspopov/picocolors/pull/87'

test('landing, navigation, preferences and public sources', async ({ page, isMobile }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  await expect(page.locator('h1')).toContainText('they traveled.')
  await expect(page.locator('.boarding')).toContainText('picocolors')
  await page.getByRole('button', { name: 'Next journey' }).click()
  await expect(page.locator('.boarding')).toContainText('strip-ansi')
  await page.getByRole('button', { name: 'Previous journey' }).click()
  if (isMobile) await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('button', { name: 'How it works' }).click()
  await expect(page.getByRole('dialog')).toContainText('SHA-512')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /projects indexed/ }).click()
  await page.getByRole('textbox', { name: 'Filter projects' }).fill('vitejs/vite')
  await expect(page.locator('.snapshots a').first()).toHaveAttribute(
    'href',
    /github.com\/vitejs\/vite\/blob\/[a-f0-9]{40}\//,
  )
  await page.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Switch to light mode' }).click()
  await page.getByRole('button', { name: '简体中文' }).click()
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await expect(page.locator('h1')).toContainText('走了多远')
  await page.locator('.vite-pin').click()
  await expect(page).toHaveURL(/to=vitejs%2Fvite%3A814120f2/)
  await expect(page.locator('.evidence')).toContainText('锁定了')
  await expect(page.locator('.evidence')).toContainText('vitejs/vite')
  expect(errors).toEqual([])
})

test('validate input, trace a PR, and inspect every link in the evidence chain', async ({ page }) => {
  await page.goto('/')
  const input = page.getByRole('textbox', { name: /GitHub username/ })
  await input.fill('https://github.com.example.org/x/y/pull/1')
  await input.press('Enter')
  await expect(page.getByRole('alert')).toBeVisible()
  await input.fill(`${firstUrl}/files`)
  await input.press('Enter')
  await expect(page).toHaveURL(first)
  await expect(page.locator('.evidence')).toContainText('picocolors@1.1.1')
  await page.locator('.evidence summary').click()
  const hashes = await page.locator('.evidence code.hash').allTextContents()
  expect(hashes).toHaveLength(2)
  expect(hashes[0].split(' · ')[1]).toBe(hashes[1].split(' · ')[1])
  expect(hashes[0]).toContain('sha512-xceH')
  const steps = [
    ['author', 'https://github.com/alexeyraspopov'],
    ['pull', firstUrl],
    ['commit', '/commit/5b01210'],
    ['release', 'https://registry.npmjs.org/picocolors/1.1.1'],
  ]
  for (const [node, href] of steps) {
    await page.locator(`.node.${node}`).click()
    await expect(page.locator('.evidence a.external').first()).toHaveAttribute('href', new RegExp(href))
  }
  await page.locator('.destination').first().click()
  await expect(page.locator('.evidence a.external').first()).toHaveAttribute(
    'href',
    /814120f2[a-f0-9]+\/pnpm-lock.yaml#L5768/,
  )
  await page.locator('.pull-list summary').click()
  await expect(page.locator('.detail-content')).toContainText('picocolors.js')
})

test('replay highlights the ordered stops, supports pause and exports a scoped witness', async ({
  page,
  isMobile,
}) => {
  await page.goto(first)
  await page.getByRole('button', { name: 'Replay route' }).click()
  await expect(page.locator('.evidence h3')).toContainText('Contributor')
  await expect(page.locator('.evidence h3')).toContainText('Pull request')
  await page.getByRole('button', { name: 'Pause' }).click()
  await page.locator('.destination').nth(1).click()
  await expect(page.locator('.evidence')).toContainText('vercel/next.js')
  if (!isMobile) {
    const download = page.waitForEvent('download')
    await page.getByRole('link', { name: 'Evidence JSON' }).click()
    const file = await download
    const actual = JSON.parse(await readFile(await file.path(), 'utf8'))
    expect(actual.request.url).toBe(firstUrl)
    expect(actual.release.archiveMember).toBe('package/picocolors.js')
    expect(actual.lock.repo).toBe('vercel/next.js')
    expect(actual.lock.integrity).toBe(actual.release.integrity)
  }
})

test('the timeline uses commit dates and maps sorted, filtered snapshots to their exact lock', async ({
  page,
}) => {
  await page.goto(first)
  const open = page.getByRole('button', { name: /^Timeline/ })
  await open.click()
  const timeline = page.getByRole('dialog', { name: 'Route timeline' })
  await expect(timeline).toContainText('First adoption is unknown')
  const dates = await timeline
    .locator('time')
    .evaluateAll((nodes) => nodes.map((node) => Date.parse(node.getAttribute('datetime') ?? '')))
  expect(dates.length).toBeGreaterThan(4)
  expect(dates).toEqual([...dates].sort((a, b) => a - b))
  await timeline.getByLabel('Snapshot year').selectOption('2024')
  const search = timeline.getByRole('textbox', { name: 'Search projects' })
  await search.fill('unknown/repo')
  await expect(timeline).toContainText('No projects found')
  await search.fill('VITEJS/VITE')
  const hit = timeline.getByRole('button', { name: /vitejs\/vite v6\.0\.0/ })
  await expect(hit).toContainText('Nov 26, 2024')
  await hit.click()
  await expect(page.locator('.evidence a.external').first()).toHaveAttribute(
    'href',
    /814120f2[a-f0-9]+\/pnpm-lock.yaml#L5768/,
  )
  await open.click()
  await timeline.getByRole('button', { name: /Published/ }).click()
  await expect(page.locator('.node.release')).toHaveAttribute('aria-pressed', 'true')
  await open.click()
  await timeline.getByRole('button', { name: /Merged/ }).click()
  await expect(page.locator('.node.pull')).toHaveAttribute('aria-pressed', 'true')
})

test('share the chosen snapshot, render/download graphics and restore it in a new session', async ({
  page,
  browser,
  baseURL,
  isMobile,
}) => {
  if (!isMobile) await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto(first)
  await page.locator('.all-locks').click()
  await page.getByRole('textbox', { name: 'Search projects' }).fill('vuejs/core')
  await page.locator('.snapshots button').filter({ hasText: 'v3.5.13' }).first().click()
  await expect(page.locator('.evidence')).toContainText('vuejs/core')
  await page.getByRole('button', { name: 'Share passport' }).click()
  await expect(page.locator('.preview img')).toHaveJSProperty('naturalWidth', 1200)
  if (!isMobile) {
    const download = page.waitForEvent('download')
    await page.getByRole('link', { name: 'Download PNG' }).click()
    const file = await download
    expect(await file.failure()).toBeNull()
    expect(file.suggestedFilename()).toBe('PR-Passport.png')
    await page.getByText('Copy link', { exact: true }).click()
    const link = await page.evaluate(() => navigator.clipboard.readText())
    expect(link).toContain('vuejs%2Fcore')
  }
  await page.getByRole('button', { name: 'GitHub README' }).click()
  const md = await page.getByLabel('Markdown', { exact: true }).inputValue()
  const match = /^\[!\[.*?\]\((.+?)\)\]\((.+)\)$/.exec(md)
  expect(match).toBeTruthy()
  if (!match) return
  expect(match[2]).toContain(baseURL + first)
  const card = await page.request.get(match[1])
  expect(card.headers()['content-type']).toContain('image/svg+xml')
  expect(await card.text()).toContain('vuejs/core v3.5.13')
  await expect(page.locator('.preview img')).toHaveJSProperty('naturalWidth', 800)
  if (!isMobile) {
    await page.getByRole('button', { name: 'Copy Markdown' }).click()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(md)
  }
  const next = await browser.newPage()
  try {
    await next.goto(match[2])
    await expect(next.locator('.evidence')).toContainText('vuejs/core')
    await expect(next.locator('meta[property="og:image"]')).toHaveAttribute('content', /vuejs%2Fcore/)
  } finally {
    await next.close()
  }
})

test('release selection persists after reload', async ({ page }) => {
  await page.goto('/pr/chalk/strip-ansi/49')
  await page.getByRole('combobox').selectOption({ index: 1 })
  const text = await page.locator('.node.release b').textContent()
  await page.reload()
  await expect(page.locator('.node.release b')).toHaveText(text ?? '')
})

test('PR details distinguish projects from snapshots and open the selected release', async ({ page }) => {
  const path = '/pr/chalk/strip-ansi/49'
  const response = await page.request.get(`/api/scan${path}`)
  const data = JSON.parse((await response.text()).trim().split('\n').at(-1) as string) as Event
  if (data.type !== 'result') throw new Error('Missing example report')
  const { routes, pulls } = data.report
  const repositories = (rs: Route[]) =>
    new Set(rs.flatMap((r) => r.locks.map((l) => l.repo.toLowerCase()))).size
  const first = routes[0]
  const next = routes[1]
  const version = pulls[next.pull].packages[next.pkg].releases[next.release].version
  const count = repositories(routes)
  expect(first.locks.length).toBeGreaterThan(repositories([first]))
  expect(count).toBeLessThan(routes.reduce((total, r) => total + repositories([r]), 0))
  await page.goto(path)
  await expect(page.locator('.metrics b').last()).toHaveText(String(count))
  await expect(page.locator('.pull-list .verified')).toContainText(`${count} projects`)
  await expect(page.getByRole('combobox').locator('option:checked')).toContainText(
    `${repositories([first])} projects`,
  )
  await expect(page.locator('.all-locks')).toContainText(`${first.locks.length} snapshots`)
  await page.locator('.pull-list summary').click()
  const row = page.locator('.release-row').filter({ has: page.getByRole('link', { name: version }) })
  await expect(row).toContainText(`Explore ${repositories([next])} projects`)
  await row.getByRole('button').click()
  await expect(page.locator('.node.release')).toBeFocused()
  await expect(page.locator('.node.release b')).toHaveText(`strip-ansi@${version}`)
  await expect(page.locator('.evidence h3')).toContainText('Release evidence')
  await page.reload()
  await expect(page.locator('.node.release b')).toHaveText(`strip-ansi@${version}`)
})

test('profile URLs, loading, cancellation, retry, partial scans and empty results', async ({ page }) => {
  // Only simulate failure boundaries. Verified routes in the tests above use the real index and reports.
  const gate = Promise.withResolvers<void>()
  let tries = 0
  await page.route('**/api/scan/u/sky*', async (r) => {
    tries++
    if (tries === 1) await gate.promise
    const event =
      tries === 2
        ? { type: 'error', issue: 'rate-limit', retryAt: '2027-01-01T00:00:00Z' }
        : {
            type: 'result',
            report: {
              path: '/u/sky',
              author: 'sky',
              checkedAt: '2026-12-01',
              coverage: { projects: 50 },
              routes: [],
              totalMerged: 0,
              pulls: [],
              issues: [],
            },
          }
    await r.fulfill({ contentType: 'application/x-ndjson', body: `${JSON.stringify(event)}\n` })
  })
  await page.goto('/')
  await page.locator('.search input').fill('https://github.com/Sky/')
  const request = page.waitForRequest('**/api/scan/u/sky')
  await page.getByRole('button', { name: 'Trace code' }).click()
  await request
  await page.getByText('Cancel', { exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Scan canceled')
  gate.resolve()
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByRole('alert')).toContainText('request limit')
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.locator('.no-results')).toContainText('No public merged PRs')
})

test('unknown public contributor and an interrupted refresh', async ({ page }) => {
  await page.route('**/api/scan/u/does-not-exist', (r) =>
    r.fulfill({ body: '{"type":"error","issue":"not-found"}\n' }),
  )
  await page.goto('/')
  await page.locator('.search input').fill('does-not-exist')
  await page.locator('.search button').click()
  await expect(page.getByRole('alert')).toContainText('No public record')
  await page.goto(first)
  await expect(page.locator('.metrics')).toBeVisible()
  await page.route('**/api/scan/**?refresh=1', (r) => r.abort())
  await page.getByRole('button', { name: 'Refresh' }).click()
  await expect(page.getByRole('alert')).toContainText('interrupted')
  await expect(page.locator('.evidence')).toContainText('vitejs/vite')
})
