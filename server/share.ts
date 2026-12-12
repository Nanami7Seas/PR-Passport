import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { renderAsync } from '@resvg/resvg-js'
import { cardArtwork, socialArtwork, summary } from './card.ts'
import type { Passport } from './passport.ts'

export { xmlEscape } from './card.ts'

function barcodeHash(p: Passport) {
  return createHash('sha256').update(p.path).digest()
}

export function card(p: Passport, query = new URLSearchParams()) {
  return cardArtwork(p, query, barcodeHash(p))
}

let globe: string | undefined
const images = new Map<string, Buffer>()
export async function social(p: Passport, query = new URLSearchParams()) {
  const s = summary(p, query)
  const fingerprint = createHash('sha256')
    .update(JSON.stringify([s, p.path, p.coverage, p.checkedAt]))
    .digest('hex')
  const existing = images.get(fingerprint)
  if (existing) return existing
  globe ??= readFileSync(process.argv.includes('--dev') ? 'public/globe.png' : 'dist/globe.png').toString(
    'base64',
  )
  const svg = socialArtwork(p, s, globe, barcodeHash(p))
  const image = await renderAsync(svg, {
    font: { loadSystemFonts: false, fontDirs: [resolve('assets/fonts')], defaultFontFamily: 'Space Grotesk' },
  })
  const png = image.asPng()
  if (images.size >= 32) images.delete(images.keys().next().value ?? '')
  images.set(fingerprint, png)
  return png
}
