import mono from '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2?url'
import heading from '@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2?url'
import { cardArtwork, socialArtwork, summary } from '../server/card.ts'
import type { Passport } from '../server/passport.ts'
import { asset } from './paths.ts'

async function base64(url: string, signal: AbortSignal) {
  const res = await fetch(url, { signal, credentials: 'omit' })
  if (!res.ok) throw new Error('Missing artwork')
  const data = await res.blob()
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(data)
  })
}

function vector(svg: string) {
  return new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
}

export async function shareImage(p: Passport, params: string, embed: boolean, signal: AbortSignal) {
  const query = new URLSearchParams(params)
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(p.path)))
  if (embed) return vector(cardArtwork(p, query, hash))

  // SVGs loaded via Image cannot request external resources. Inline our own
  // globe and fonts before rasterizing to keep the canvas safe to export.
  const [globe, title, text] = await Promise.all(
    [asset('/globe.png'), heading, mono].map((url) => base64(url, signal)),
  )
  const fonts = `<style>
    @font-face{font-family:'Space Grotesk';font-weight:700;src:url(data:font/woff2;base64,${title})}
    @font-face{font-family:'IBM Plex Mono';font-weight:500;src:url(data:font/woff2;base64,${text})}
  </style>`
  const svg = socialArtwork(p, summary(p, query), globe, hash, fonts)
  const img = new Image()
  img.src = URL.createObjectURL(vector(svg))
  try {
    await img.decode()
    signal.throwIfAborted()
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas unavailable')
    context.drawImage(img, 0, 0)
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG encoding failed'))), 'image/png'),
    )
  } finally {
    URL.revokeObjectURL(img.src)
  }
}
