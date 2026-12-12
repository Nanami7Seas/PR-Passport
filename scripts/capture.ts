import { mkdir, unlink } from 'node:fs/promises'
import { setTimeout as present } from 'node:timers/promises'
import { chromium, type Page, webkit } from '@playwright/test'
import sharp from 'sharp'
import { preview } from 'vite'

const media = 'docs/media'
const destination = './#/pr/alexeyraspopov/picocolors/87'
const frames: Buffer[] = []
const delay: number[] = []
const width = 1080
const height = 690
const viewport = { width: 1440, height: 920 }
await mkdir(media, { recursive: true })

// The pauses below pace the recording. Page readiness is always checked separately.
async function frame(page: Page, ms: number) {
  await page.evaluate(() => document.fonts.ready)
  const pixels = await sharp(await page.screenshot())
    .resize(width, height)
    .removeAlpha()
    .raw()
    .toBuffer()
  frames.push(pixels)
  delay.push(ms)
  if (ms >= 500) await present(ms)
}
async function screenshot(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready)
  const pixels = await page.screenshot({ fullPage: true, animations: 'disabled' })
  await sharp(pixels)
    .png({ palette: true, effort: 7, colours: 256, dither: 0.12 })
    .toFile(`${media}/${name}.png`)
}
async function tour(baseURL: string) {
  const browser = await chromium.launch()
  try {
    const context = await browser.newContext({
      baseURL,
      viewport,
      recordVideo: { dir: '.work/recording', size: viewport },
    })
    const page = await context.newPage()
    const clip = page.video()
    await page.goto('./')
    await page.locator('.boarding').waitFor()
    await page.locator('.world img').evaluate((img: HTMLImageElement) => img.decode())
    await frame(page, 1800)
    await page.locator('.open-passport').hover()
    await frame(page, 600)
    await page.locator('.open-passport').click()
    await page.locator('.evidence').waitFor()
    await frame(page, 1600)
    const graph = page.locator('.journey')
    await graph.evaluate((node) => node.scrollIntoView({ behavior: 'smooth', block: 'center' }))
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          function stable() {
            const top = window.scrollY
            requestAnimationFrame(() => (Math.abs(top - window.scrollY) < 0.01 ? resolve() : stable()))
          }
          requestAnimationFrame(stable)
        }),
    )
    for (const step of ['pull', 'commit', 'release']) {
      await page.locator(`.node.${step}`).click()
      await frame(page, 1300)
    }
    await page.locator('.destination').first().click()
    await page.locator('.evidence summary').click()
    await frame(page, 1600)
    await page.locator('.evidence summary').click()
    await page.locator('.all-locks').click()
    await page.getByRole('dialog').waitFor()
    await frame(page, 1100)
    await page.getByRole('textbox', { name: 'Search projects' }).pressSequentially('vuejs', { delay: 100 })
    await frame(page, 800)
    await page.locator('.snapshots button').filter({ hasText: 'v3.5.13' }).first().click()
    await page.locator('.evidence').getByText('vuejs/core').waitFor()
    await frame(page, 1300)
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }))
    await page.waitForFunction(() => window.scrollY === 0)
    await page.getByRole('button', { name: 'Share passport' }).click()
    await page.locator('.preview img').evaluate((img: HTMLImageElement) => img.decode())
    await frame(page, 1900)
    await page.getByRole('button', { name: 'GitHub README' }).click()
    await page.locator('textarea').waitFor()
    await page.locator('.preview img').evaluate((img: HTMLImageElement) => img.decode())
    await frame(page, 1700)
    await context.close()
    if (clip) {
      await clip.saveAs(`${media}/demo.webm`)
      const original = await clip.path()
      await unlink(original)
    }
    const full = Buffer.concat(frames)
    await sharp(full, { raw: { width, height: height * frames.length, pageHeight: height, channels: 3 } })
      .gif({ loop: 0, delay, effort: 6, dither: 0.2, colours: 256 })
      .toFile(`${media}/demo.gif`)
    const still = await browser.newPage({ baseURL, viewport, reducedMotion: 'reduce' })
    await still.goto('./')
    await still.locator('.boarding').waitFor()
    await still.locator('.world img').evaluate((img: HTMLImageElement) => img.decode())
    await screenshot(still, 'home')
    await still.goto(destination)
    await still.locator('.evidence').waitFor()
    await screenshot(still, 'passport')
    await still.locator('.all-locks').click()
    await still.locator('.timeline').waitFor()
    await still.getByRole('dialog').screenshot({ path: `${media}/timeline.png`, animations: 'disabled' })
    await still.keyboard.press('Escape')
    const download = still.waitForEvent('download')
    await still.getByRole('link', { name: 'Evidence JSON' }).click()
    const evidence = await download
    await evidence.saveAs(`${media}/${evidence.suggestedFilename()}`)
    await still.getByRole('button', { name: 'Share passport' }).click()
    for (const [type, ext] of [
      ['image', 'png'],
      ['card', 'svg'],
    ]) {
      if (type === 'card') await still.getByRole('button', { name: 'GitHub README' }).click()
      const pending = still.waitForEvent('download')
      await still.getByRole('link', { name: `Download ${ext.toUpperCase()}` }).click()
      await (await pending).saveAs(`${media}/${type}.${ext}`)
    }
    await still.keyboard.press('Escape')
    await still.getByRole('button', { name: '简体中文' }).click()
    await still.getByRole('button', { name: '切换至浅色模式' }).click()
    await still.locator('.node.release').click()
    await screenshot(still, 'passport-zh')
    await still.goto('./')
    await still.locator('.boarding').waitFor()
    await screenshot(still, 'home-zh')
    const cover = await browser.newPage({
      baseURL,
      viewport: { width: 1360, height: 850 },
      reducedMotion: 'reduce',
    })
    await cover.goto('./')
    await cover.locator('.boarding').waitFor()
    await cover.evaluate(async () => {
      await document.fonts.ready
      await Promise.all([...document.images].map((i) => i.decode()))
    })
    const clipArea = { x: 40, y: 0, width: 1280, height: 640 }
    const nextSection = await cover.locator('.featured').boundingBox()
    if (!nextSection || nextSection.y < clipArea.height) throw new Error('Cover crops the featured heading')
    await sharp(await cover.screenshot({ animations: 'disabled', clip: clipArea }))
      .png({ palette: true, effort: 7, colours: 256, dither: 0.12 })
      .toFile('public/cover.png')
    await cover.close()
  } finally {
    await browser.close()
  }
  const mobile = await webkit.launch()
  try {
    const page = await mobile.newPage({
      baseURL,
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      reducedMotion: 'reduce',
    })
    await page.goto(destination)
    await page.locator('.evidence').waitFor()
    await screenshot(page, 'mobile')
  } finally {
    await mobile.close()
  }
}

const app = await preview({ mode: 'pages', preview: { host: '127.0.0.1', port: 4319, strictPort: true } })
try {
  const base = app.resolvedUrls?.local[0]
  if (!base) throw new Error('Cannot open static preview')
  await tour(base)
  console.log(`Recorded the static build, PNG, SVG, WebM and ${frames.length} GIF frames in ${media}`)
} finally {
  await app.close()
}
