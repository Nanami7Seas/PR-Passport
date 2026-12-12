import { expect, test } from '@playwright/test'
import type { Event } from '../../server/passport.ts'

const path = '/pr/alexeyraspopov/picocolors/87'
const sample = `/api/scan${path}`
const failure = {
  status: 503,
  contentType: 'application/json',
  body: JSON.stringify({ issue: 'unavailable' }),
}

test('a failed catalog or coverage response leaves a working query and useful feedback', async ({ page }) => {
  const crashes: string[] = []
  page.on('pageerror', (e) => crashes.push(e.message))
  await page.route('**/api/explore', (r) => r.fulfill(failure), { times: 1 })
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText('Unable to load examples')
  await expect(page.locator('.search input')).toBeEditable()
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.locator('.boarding')).toContainText('picocolors')
  await page.route('**/api/coverage', (r) => r.fulfill(failure))
  await page.locator('.index-summary').click()
  await expect(page.getByRole('dialog')).toContainText('Could not load the index')
  await page.keyboard.press('Escape')
  await page.locator('.open-passport').click()
  await expect(page.locator('.evidence')).toContainText('vitejs/vite')
  expect(crashes).toEqual([])
})

test('a silent proxy hits the client deadline and retry restores a working result', async ({ page }) => {
  await page.clock.install()
  const seen = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  await page.route(
    `**${sample}`,
    async (route) => {
      seen.resolve()
      await release.promise
      await route.abort()
    },
    { times: 1 },
  )
  await page.goto(path)
  try {
    await seen.promise
    await expect(page.getByRole('status')).toContainText('Starting')
    await page.clock.fastForward(96_000)
    await expect(page.getByRole('alert')).toContainText('ran out of time')
  } finally {
    release.resolve()
  }
  await page.route(`**${sample}?refresh=1`, async (route) => {
    const saved = await page.request.get(sample)
    await route.fulfill({ response: saved })
  })
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.locator('.evidence')).toContainText('vitejs/vite')
})

test('a partial refresh can still be audited, and a removed focus is never displayed as current', async ({
  page,
}) => {
  const data = await page.request.get(sample)
  const event = JSON.parse((await data.text()).trim().split('\n').at(-1) as string) as Event
  if (event.type !== 'result') throw new Error('Missing bundled proof')
  event.report.previous = true
  event.report.issues = ['rate-limit']
  event.report.retryAt = '2027-01-01T00:00:00Z'
  await page.route(`**${sample}`, (r) =>
    r.fulfill({ contentType: 'application/x-ndjson', body: `${JSON.stringify(event)}\n` }),
  )
  await page.goto(`${path}?via=removed`)
  await expect(page.getByText(/last saved scan/)).toBeVisible()
  await expect(page.getByText(/no longer in this scan/)).toBeVisible()
  await expect(page.getByText(/Retry after/)).toBeVisible()
  await page.locator('.node.release').click()
  await expect(page.getByText(/no longer in this scan/)).toHaveCount(0)
  await expect(page.locator('.evidence')).toContainText('picocolors.js')
  await expect(page.locator('.evidence code.hash')).toContainText('sha512-')
  await expect(page.getByRole('link', { name: 'Evidence JSON' })).toHaveAttribute(
    'download',
    'pr-passport-87-evidence.json',
  )
})

test('the production HTTP surface exposes only public assets and validates scan paths', async ({
  request,
}) => {
  const health = await request.get('/healthz')
  expect(await health.json()).toMatchObject({ ok: true })
  const explorer = await (await request.get('/api/explore')).json()
  const index = await (await request.get('/api/coverage')).json()
  expect(explorer.coverage).toEqual(index.coverage)
  expect(index.snapshots).toHaveLength(index.coverage.snapshots)
  for (const secret of [
    '/.env',
    '/.cache/index.json',
    '/server/main.ts',
    '/data/examples.json',
    '/node_modules/react/index.js',
  ]) {
    expect((await request.get(secret)).status()).toBe(404)
  }
  expect((await request.get('/api/scan/u/bad--username')).status()).toBe(400)
  expect((await request.post(sample)).status()).toBe(405)
  const notices = await request.get('/notices.txt')
  expect(await notices.text()).toContain('lucide-react')
  expect(await notices.text()).toContain('Evan You')
  const result = await request.get(path)
  expect(result.headers()['content-security-policy']).toContain("frame-ancestors 'none'")
  expect((await request.get(sample)).headers()['cache-control']).toBe('no-store')
  const card = await request.get(`/card${path}.svg?via=removed`)
  expect(card.headers()['cache-control']).toContain('max-age=3600')
  expect(await card.text()).toContain('Shared route unavailable')
})
