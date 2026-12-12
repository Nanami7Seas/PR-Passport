import { readFile } from 'node:fs/promises'
import { expect, type Page, test } from '@playwright/test'
import { stats } from '../../server/passport.ts'
import { examples } from '../../server/service.ts'

const first = '#/pr/alexeyraspopov/picocolors/87'
async function checkWidth(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
}
test('four offline passports and all evidence steps work in the project directory', async ({
  page,
  baseURL,
}) => {
  const requests: string[] = []
  const failures: string[] = []
  page.on('pageerror', (e) => failures.push(e.message))
  page.on('request', (req) => requests.push(req.url()))
  await page.goto('./')
  await expect(page.locator('.boarding')).toBeVisible()
  await checkWidth(page)
  const separation = await page.locator('.atlas').evaluate((atlas) => {
    const a = atlas.querySelector('.origin')?.getBoundingClientRect()
    const b = atlas.querySelector('.parcel')?.getBoundingClientRect()
    return a && b ? b.left - a.right : -1
  })
  expect(separation).toBeGreaterThan(0)
  await page.getByRole('link', { name: 'GitHub · View pull request evidence' }).click()
  await expect(page.locator('.node.pull')).toHaveAttribute('aria-pressed', 'true')
  for (const step of ['author', 'pull', 'commit', 'release']) {
    await page.locator(`.node.${step}`).focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(new RegExp(`step=${step}`))
    await expect(page.locator('.evidence a.external').first()).toHaveAttribute('href', /^https:\/\//)
  }
  await page.locator('.destination').first().click()
  await expect(page.locator('.evidence a.external').first()).toHaveAttribute(
    'href',
    /vitejs\/vite\/blob\/814120f2.+#L5768/,
  )
  await page.locator('.evidence summary').click()
  const hashes = await page.locator('.evidence code.hash').allTextContents()
  expect(hashes).toHaveLength(2)
  expect(hashes[0].split(' · ')[1]).toEqual(hashes[1].split(' · ')[1])
  await page.locator('.all-locks').click()
  await page.getByRole('textbox', { name: 'Search projects' }).fill('vuejs')
  await page.locator('.timeline button').filter({ hasText: 'v3.5.13' }).first().click()
  await page.reload()
  await expect(page.locator('.evidence')).toContainText('vuejs/core')
  expect(examples).toHaveLength(4)
  for (const p of examples) {
    await page.goto(`./#${p.path}`)
    await expect(page.locator('.document h1')).toHaveText(`@${p.author}`)
    await expect(page.locator('.metrics b').last()).toHaveText(String(stats(p).projects))
    await checkWidth(page)
  }
  await page.locator('.back').click()
  await page.locator('.index-summary').click()
  await page.getByLabel('Filter projects').fill('vitejs')
  await expect(page.locator('.snapshots')).toContainText('v6.0.0')
  await page.keyboard.press('Escape')
  expect(
    requests.filter(
      (url) => !baseURL || !url.startsWith(baseURL) || /\/api\/|\.bin$|manifest\.json/.test(url),
    ),
  ).toEqual([])
  expect(failures).toEqual([])
})

test('personalized downloads, copied README and deep links survive a clean browser session', async ({
  page,
  browser,
  baseURL,
  isMobile,
}) => {
  await page.goto(`./${first}`)
  await page.locator('.destination').nth(1).click()
  const project = 'vercel/next.js'
  await expect(page.locator('.evidence')).toContainText(project)
  if (!isMobile) {
    const download = page.waitForEvent('download')
    await page.getByRole('link', { name: 'Evidence JSON' }).click()
    const data = JSON.parse(await readFile(await (await download).path(), 'utf8'))
    expect(data.lock.repo).toBe(project)
    expect(data.lock.integrity).toBe(data.release.integrity)
  }
  await page.getByRole('button', { name: 'Share passport' }).click()
  for (const ext of ['PNG', 'SVG']) {
    if (ext === 'SVG') await page.getByRole('button', { name: 'GitHub README' }).click()
    await expect(page.locator('.preview img')).toHaveJSProperty('naturalWidth', ext === 'PNG' ? 1200 : 800)
    await checkWidth(page)
    const pending = page.waitForEvent('download')
    await page.getByRole('link', { name: `Download ${ext}` }).click()
    const data = await readFile(await (await pending).path())
    if (ext === 'PNG') {
      expect(data.readUInt32BE(16)).toBe(1200)
      expect(data.readUInt32BE(20)).toBe(630)
    } else {
      expect(data.toString()).toContain('alexeyraspopov')
      expect(data.toString()).toContain(project)
    }
  }
  const markdown = await page.getByLabel('Markdown', { exact: true }).inputValue()
  expect(markdown).toContain('(./pr-passport.svg)')
  await page.getByRole('button', { name: 'Copy Markdown' }).click()
  await expect(page.getByText('Copied', { exact: true }).or(page.getByLabel('Copy manually'))).toBeVisible()
  const url = markdown.slice(markdown.lastIndexOf('](') + 2, -1)
  expect(url.startsWith(`${baseURL + first}?via=`)).toBeTruthy()
  const stranger = await browser.newPage()
  try {
    await stranger.goto(url)
    await expect(stranger.locator('.evidence')).toContainText(project)
  } finally {
    await stranger.close()
  }
})

test('Chinese, light mode, search input and navigation work from a fresh URL', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('button', { name: '简体中文' }).click()
  await page.getByRole('button', { name: '切换至浅色模式' }).click()
  const input = page.locator('.search input')
  await input.fill('https://github.com.example.com/sky')
  await input.press('Enter')
  await expect(page.getByRole('alert')).toBeVisible()
  await input.fill('https://github.com/AlexeyRaspopov/picocolors/pull/87')
  await input.press('Enter')
  await expect(page.locator('.evidence')).toContainText('锁定了')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await expect(page.locator('.evidence')).toContainText('锁定了')
  await checkWidth(page)
  await page.goBack()
  await expect(page.locator('.boarding')).toBeVisible()
})

test('a mismatched example hash and a cross-deployment manifest fail closed', async ({ page }) => {
  await page.route('**/data/examples/**', (route) => route.fulfill({ json: examples[0] }))
  await page.goto(`./${first}`)
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.locator('.document')).toHaveCount(0)
  await page.route('**/data/manifest.json', (route) => route.fulfill({ json: {} }))
  await page.goto('./#/u/octocat')
  await expect(page.getByRole('alert')).toContainText('Scan interrupted')
  await expect(page.locator('.document')).toHaveCount(0)
})
