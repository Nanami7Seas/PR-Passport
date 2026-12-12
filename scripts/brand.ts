import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { Resvg } from '@resvg/resvg-js'

const folder = 'assets/brand'
await mkdir(folder, { recursive: true })
const logo = await readFile('public/passport.svg', 'utf8')
const icon = logo.slice(logo.indexOf('>') + 1, logo.lastIndexOf('</svg>'))
const avatar =
  new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 64 64">
  <rect width="64" height="64" fill="#081021" rx="15"/>
  <g transform="translate(12 10) rotate(-7 20 22)" fill="none">${icon}</g>
</svg>`)
await writeFile(`${folder}/avatar.png`, avatar.render().asPng())
for (const [theme, color] of [
  ['dark', '#f4f8ff'],
  ['light', '#0b1529'],
]) {
  const mark = new Resvg(
    `<svg xmlns="http://www.w3.org/2000/svg" width="478" height="108">
    <g transform="translate(9 9) scale(2.04) rotate(-7 20 22)" fill="none">${icon}</g>
    <text x="114" y="76" fill="${color}" font-family="Space Grotesk" font-weight="700" font-size="64" letter-spacing="-3">PR Passport</text>
  </svg>`,
    { font: { loadSystemFonts: false, fontFiles: [resolve('assets/fonts/SpaceGrotesk-Bold.ttf')] } },
  )
  // Convert glyphs to paths so neither a font download nor a local font is required.
  const svg = mark.toString().replace(/<svg([^>]*)>/, '<svg$1 role="img"><title>PR Passport</title>')
  if (svg.includes('<text') || svg.length < 1500) throw new Error('Unable to outline the wordmark')
  await writeFile(`${folder}/wordmark-on-${theme}.svg`, svg)
}
