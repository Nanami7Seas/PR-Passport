import { readFile } from 'node:fs/promises'
import { AxeBuilder } from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

test('the deployed site exposes credits and static files, with no fallback to server endpoints', async ({
  request,
}) => {
  for (const path of [
    'api/explore',
    'api/coverage',
    'api/scan/u/sky',
    'server/main.ts',
    '.env',
    'data/locks.json.gz',
    'node_modules/react/package.json',
  ]) {
    expect((await request.get(path)).status(), path).toBe(404)
  }
  const credits = await request.get('notices.txt')
  expect(credits.ok()).toBe(true)
  const notices = await credits.text()
  expect(notices).toContain('PR Passport contributors')
  expect(notices).toContain('acorn')
  expect(notices).toContain('lucide-react')
  const catalog = await (await request.get('data/explore.json')).json()
  const index = await (await request.get('data/coverage.json')).json()
  expect(index.version).toBe(catalog.version)
  expect(index.snapshots.length).toBe(catalog.coverage.snapshots)
  expect(catalog.examples).toHaveLength(4)
})

test('the static README workflow is accessible with the keyboard in both themes', async ({ page }) => {
  await page.goto('./#/pr/alexeyraspopov/picocolors/87')
  await page.getByRole('button', { name: 'Share passport' }).click()
  await page.getByRole('button', { name: 'GitHub README' }).click()
  await page.locator('.preview img').evaluate((img: HTMLImageElement) => img.decode())
  await page.getByText('Update weekly with GitHub Actions').focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('dialog details')).toHaveAttribute('open', '')
  const audit = async () => {
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(violations.map((rule) => [rule.id, rule.nodes.map((node) => node.target)])).toEqual([])
  }
  await audit()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Share passport' })).toBeFocused()
  await page.getByRole('button', { name: 'Switch to light mode' }).click()
  await page.getByRole('button', { name: 'Share passport' }).click()
  await page.getByRole('button', { name: 'GitHub README' }).click()
  await page.locator('.preview img').evaluate((img: HTMLImageElement) => img.decode())
  await audit()
})

test('a local preview offers the original workflow template even without clipboard access', async ({
  page,
}) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
  await page.goto('./#/pr/alexeyraspopov/picocolors/87')
  await page.getByRole('button', { name: 'Share passport' }).click()
  await page.getByRole('button', { name: 'GitHub README' }).click()
  await page.getByText('Update weekly with GitHub Actions').click()
  const template = (await readFile('docs/profile-card.yml', 'utf8')).replaceAll('\r\n', '\n')
  await page.getByRole('button', { name: 'Copy template' }).click()
  await expect(page.getByLabel('Copy manually')).toHaveValue(template)
  const pending = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download template' }).click()
  const file = await pending
  expect(file.suggestedFilename()).toBe('pr-passport.template.yml')
  expect((await readFile(await file.path(), 'utf8')).replaceAll('\r\n', '\n')).toBe(template)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('a partial static deployment cannot mix a new snapshot list with an old total', async ({ page }) => {
  await page.route('**/data/coverage.json', (route) =>
    route.fulfill({ json: { version: 'different', snapshots: [] } }),
  )
  await page.goto('./')
  await page.locator('.boarding').waitFor()
  await page.locator('.index-summary').click()
  await expect(page.getByRole('dialog')).toContainText('Could not load the index.')
})
