import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { expect, type Route, test } from '@playwright/test'
import { sri, tgz } from '../archive.ts'

const api = 'https://api.github.com'
const headers = {
  'access-control-allow-origin': '*',
  'access-control-expose-headers': 'x-ratelimit-remaining,x-ratelimit-reset,retry-after',
  'x-ratelimit-remaining': '17',
}
const limited = {
  status: 403,
  json: { message: 'API rate limit exceeded' },
  headers: {
    ...headers,
    'x-ratelimit-remaining': '0',
    'x-ratelimit-reset': String(Math.ceil(Date.now() / 1000) + 1800),
  },
}
function response(route: Route, json: unknown) {
  return route.fulfill({ json, headers })
}

test('retry after a Pages deployment updates the catalog for both the scan and coverage panel', async ({
  page,
}) => {
  const current = JSON.parse(await readFile('dist-pages/data/explore.json', 'utf8'))
  let reads = 0
  await page.route('**/data/explore.json', (r) => {
    if (++reads > 1) return r.continue()
    return r.fulfill({
      json: { ...current, version: '0'.repeat(64), coverage: { ...current.coverage, projects: 0 } },
    })
  })
  await page.route(`${api}/**`, (r) =>
    response(r, r.request().url().includes('/users/') ? { login: 'sky' } : { total_count: 0, items: [] }),
  )
  await page.goto('./#/u/sky')
  await expect(page.getByRole('alert')).toContainText('Scan interrupted')
  await expect(page.locator('.index-summary')).toContainText('0 projects indexed')
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.locator('.document h1')).toHaveText('@sky')
  expect(reads).toBe(2)
  await expect(page.locator('.index-summary')).toContainText(`${current.coverage.projects} projects indexed`)
  await page.locator('.index-summary').click()
  await expect(page.locator('.snapshots a')).toHaveCount(current.coverage.snapshots)
})

test('a removed public profile expires both the passport and its cached API response', async ({ page }) => {
  let lookups = 0
  await page.route(`${api}/**`, (r) => {
    if (r.request().url().includes('/search/issues')) return response(r, { total_count: 0, items: [] })
    if (++lookups === 1) return response(r, { login: 'sky' })
    return r.fulfill({ status: lookups === 2 ? 410 : 404, headers })
  })
  await page.goto('./')
  await page.locator('.search input').fill('sky')
  await page.locator('.search input').press('Enter')
  await expect(page.locator('.document h1')).toHaveText('@sky')
  await page.getByRole('button', { name: 'Refresh' }).click()
  await expect(page.getByRole('alert')).toContainText('No public record found')
  await expect(page.locator('.document')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Share passport' })).toHaveCount(0)
  // Revisit in the same tab without destroying the worker or bypassing its caches.
  await page.goBack()
  await expect(page.locator('.search input')).toBeVisible()
  await page.goForward()
  await expect(page.getByRole('alert')).toContainText('No public record found')
  expect(lookups).toBe(3)
})

test('an unavailable featured PR retains its explicitly labeled, dated snapshot', async ({ page }) => {
  await page.route(`${api}/**`, (r) => r.fulfill({ status: 404, headers }))
  await page.goto('./#/pr/alexeyraspopov/picocolors/87')
  await expect(page.locator('.document h1')).toHaveText('@alexeyraspopov')
  const saved = await page.locator('.checked span').first().textContent()
  expect(saved).toContain('Saved scan')
  await page.getByRole('button', { name: 'Refresh' }).click()
  await expect(page.getByText(/Refresh interrupted/)).toBeVisible()
  await expect(page.locator('.checked span').first()).toHaveText(saved ?? '')
  await expect(page.locator('.evidence')).toBeVisible()
})

test('cancel terminates the worker, retry can query an empty public profile', async ({ page }) => {
  const gate = Promise.withResolvers<void>()
  const started = Promise.withResolvers<void>()
  let attempts = 0
  await page.route(`${api}/**`, async (r) => {
    const { pathname } = new URL(r.request().url())
    if (pathname === '/search/issues') return response(r, { total_count: 0, items: [] })
    if (++attempts === 1) {
      started.resolve()
      await gate.promise
      return r.abort().catch(() => {})
    }
    return response(r, { login: 'sky' })
  })
  await page.goto('./')
  const input = page.locator('.search input')
  await input.fill('https://github.com/sky')
  await input.press('Enter')
  await started.promise
  try {
    await expect(page.getByRole('status')).toContainText('Finding the GitHub profile')
    await page.getByRole('button', { name: 'Cancel' }).click()
    await expect(page.getByRole('alert')).toContainText('Scan canceled')
    await page.getByRole('button', { name: 'Retry' }).click()
    await expect(page.locator('.no-results')).toContainText('No public merged PRs found')
    expect(attempts).toBe(2)
  } finally {
    gate.resolve()
  }
  await expect(page.locator('.allowance')).toContainText('17 API requests left')
})

test('rate limits show a reset time and saved evidence survives a failed refresh', async ({ page }) => {
  await page.route(`${api}/**`, (r) => r.fulfill(limited))
  await page.goto('./#/u/sky')
  await expect(page.getByRole('alert')).toContainText('Retry after')
  await page.getByRole('link', { name: 'Explore a saved example' }).click()
  await expect(page.locator('.document h1')).toHaveText('@alexeyraspopov')
  const projects = (await page.locator('.metrics b').last().textContent()) ?? ''
  expect(Number(projects)).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Refresh' }).click()
  await expect(page.getByText(/Refresh interrupted/)).toBeVisible()
  await expect(page.locator('.metrics b').last()).toHaveText(projects)
  await expect(page.locator('.evidence')).toBeVisible()
})

test('a missing profile and an unmerged PR have distinct outcomes', async ({ page }) => {
  await page.route(`${api}/**`, (r) =>
    r.request().url().includes('/users/')
      ? r.fulfill({ status: 404, headers })
      : response(r, {
          number: 2,
          title: 'Not yet',
          user: { login: 'sky' },
          state: 'open',
          merged: false,
          base: { repo: { private: false, full_name: 'org/pkg' } },
        }),
  )
  await page.goto('./#/u/missing')
  await expect(page.getByRole('alert')).toContainText('No public record found')
  await page.goto('./#/pr/org/pkg/2')
  await expect(page.locator('.no-results')).toContainText('has not been merged')
  await expect(page.locator('.metrics b')).toHaveText(['0', '0', '0', '0'])
})

// Test-only responses exercise the real browser archive verifier with deliberately different
// bytes at an indexed version. The actual downstream snapshots must not be credited.
test('worker verifies a release, rejects a different archive at the same version and preserves partial scans', async ({
  page,
  context,
}) => {
  const repo = 'org/picocolors',
    name = 'picocolors',
    version = '1.1.1'
  const origin = `${api}/repos/${repo}`
  const merge = 'b'.repeat(40)
  const text = 'export const color = true\n'
  const sha = createHash('sha1').update(`blob ${text.length}\0${text}`).digest('hex')
  const file = { filename: 'index.js', sha, status: 'added', patch: `@@ -0,0 +1 @@\n+${text}` }
  const user = { login: 'sky' }
  const archive = tgz([
    ['package/package.json', JSON.stringify({ name, version })],
    ['package/index.js', text],
  ])
  const tarball = 'https://registry.npmjs.org/picocolors/-/picocolors-1.1.1.tgz'
  const dist = { integrity: sri(archive), tarball }
  const metadata = {
    name,
    versions: {
      [version]: { name, version, dist, gitHead: merge, repository: `https://github.com/${repo}` },
    },
    time: { [version]: '2024-10-16T12:00:00Z' },
  }
  const files = [file]
  const responses = new Map<string, unknown>([
    [`${api}/users/sky`, user],
    [
      `${origin}/pulls/1`,
      {
        user,
        title: 'Enable colors',
        state: 'closed',
        number: 1,
        merged: true,
        merged_at: '2024-09-04T01:00:00Z',
        merge_commit_sha: merge,
        changed_files: 1,
        base: { repo: { private: false, full_name: repo } },
      },
    ],
    [`${origin}/pulls/1/files?per_page=100`, files],
    [`${origin}/commits/${merge}?per_page=100`, { sha: merge, parents: [{ sha: 'a'.repeat(40) }], files }],
    [`https://raw.githubusercontent.com/${repo}/${merge}/package.json`, { name }],
    ['https://registry.npmjs.org/picocolors', metadata],
  ])
  const loaded = new Set<string>()
  context.on('request', (r) => {
    if (r.url().endsWith('.bin')) loaded.add(r.url())
  })
  await context.route('https://**/*', (r) => {
    const url = r.request().url()
    if (url.includes('/search/issues'))
      return response(r, {
        total_count: 2,
        items: [1, 2].map((number) => ({ user, number, pull_request: {}, repository_url: origin })),
      })
    if (url === `${origin}/pulls/2`) return r.fulfill(limited)
    if (url === tarball) return r.fulfill({ headers, body: archive })
    if (url.endsWith('/index.js')) return r.fulfill({ headers, body: text })
    if (!responses.has(url)) return r.abort()
    return response(r, responses.get(url))
  })
  await page.goto('./#/u/sky')
  await expect(page.locator('.metrics b')).toHaveText(['1', '1', '1', '0'])
  await expect(page.locator('.no-lock')).toBeVisible()
  await expect(page.getByText(/Retry after/)).toBeVisible()
  expect(loaded.size).toBe(2)
})
