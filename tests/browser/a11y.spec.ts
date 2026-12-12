import { AxeBuilder } from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

async function audit(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect.soft(violations.map((rule) => ({ id: rule.id, nodes: rule.nodes.map((n) => n.target) }))).toEqual([])
}

test('the entry page, graph, share sheet and light theme meet automated WCAG checks', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.boarding')).toBeVisible()
  await audit(page)
  await page.locator('.open-passport').click()
  await expect(page.locator('.evidence')).toBeVisible()
  await audit(page)
  await page.getByRole('button', { name: /^Timeline/ }).click()
  await expect(page.locator('.timeline')).toBeVisible()
  await audit(page)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Share passport' }).click()
  await page.locator('.preview img').evaluate((e: HTMLImageElement) => e.decode())
  await audit(page)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Switch to light mode' }).click()
  await audit(page)
  await page.goto('/')
  await expect(page.locator('.boarding')).toBeVisible()
  await audit(page)
})

test('keyboard users can navigate every stop, reach the evidence and escape the modal', async ({ page }) => {
  await page.goto('/pr/alexeyraspopov/picocolors/87')
  const first = page.locator('.node.author')
  await first.focus()
  for (const selector of ['.node.author', '.node.pull', '.node.commit', '.node.release', '.destination']) {
    const stop = page.locator(selector).first()
    await expect(stop).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(stop).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('Tab')
  }
  const share = page.getByRole('button', { name: 'Share passport' })
  await share.focus()
  await page.keyboard.press('Space')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(share).toBeFocused()
})
