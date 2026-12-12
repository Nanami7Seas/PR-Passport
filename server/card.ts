import { type Passport, readFocus, revision, routeDetails, stampText, stats } from './passport.ts'

export function xmlEscape(text: string) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}
// Keep the version, PR number or revision visible when the name is long.
function clip(s: string, n: number) {
  if (s.length <= n) return s
  const suffix = s.slice(Math.max(s.lastIndexOf('@'), s.lastIndexOf(' '), s.length - Math.floor(n * 0.6)))
  return `${s.slice(0, n - suffix.length - 3)}...${suffix}`
}
function nameSize(login: string, width: number, max: number) {
  const units = [...login].reduce(
    (sum, c) => sum + (/[MWmw]/.test(c) ? 1.05 : /[iltI1-]/.test(c) ? 0.48 : /[A-Z]/.test(c) ? 0.8 : 0.64),
    1.06,
  )
  return Math.min(max, Math.floor(width / units))
}
const peach = '#ff975a',
  blue = '#83baff',
  snow = '#f4f8ff',
  gray = '#adbfdb',
  paper = '#0b1529'
const sans = "'Space Grotesk',Arial,sans-serif"
const mono = "'IBM Plex Mono','Courier New',monospace"
function label(
  x: number,
  y: number,
  content: string,
  size: number,
  color = snow,
  bold = false,
  spacing = 0,
  anchor = 'start',
) {
  return `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="${bold ? sans : mono}" font-size="${size}" font-weight="${bold ? 700 : 500}" letter-spacing="${spacing}" fill="${color}">${xmlEscape(content)}</text>`
}
function mark(x: number, y: number) {
  return `<g transform="translate(${x} ${y})"><rect width="32" height="39" fill="${peach}" rx="6"/><g stroke="${paper}" stroke-width="2" fill="none"><circle cx="16" cy="16" r="9.6"/><ellipse cx="16" cy="16" rx="4" ry="9.6"/><path d="M6 16h20M10 31h12"/></g></g>`
}
function seal(x: number, y: number, scale: number, word: string) {
  const letters = [...`PR PASSPORT  +  ${word}  +  `]
  return `<g transform="translate(${x} ${y}) scale(${scale}) rotate(-16)" fill="none" stroke="${peach}">
    <circle r="110" stroke-width="3"/><circle r="103" stroke-width="1.5"/><circle r="73" stroke-width="2"/>
    <g stroke="none">${letters.map((ch, i) => `<g transform="rotate(${-55 + (360 * i) / letters.length})">${label(0, -82, ch, 19, peach, true, 0, 'middle')}</g>`).join('')}</g>
    <g stroke-width="2" opacity=".8"><circle r="50"/><ellipse rx="22" ry="50"/><path d="M-50 0h100M-41 -27h82M-41 27h82"/></g>
    <path d="M-48 9l4-9 31-6 30-47 7 1-11 42 33-3q30 8 0 14L13 2l12 44-8 1-31-45-28 5-9 12-6-1 4-18-4-18 6-1z" stroke="${paper}" stroke-width="3" fill="${peach}" transform="rotate(-18)"/>
  </g>`
}
function barcode(bits: Uint8Array, x: number, y: number) {
  return `<g transform="translate(${x} ${y})" fill="${gray}">${[...bits].map((b, i) => `<rect x="${i * 4}" width="${1 + (b % 3)}" height="26"/>`).join('')}</g>`
}
// Passport numbers identify the merge behind the selected route, even when the lock index changes.
export function passportNumber(p: Passport, routeIndex: number) {
  const sha = p.pulls[p.routes[routeIndex]?.pull ?? 0]?.mergeSha
  return sha ? `PP-${sha.slice(0, 8).toUpperCase()}` : ''
}
export function summary(p: Passport, query: URLSearchParams) {
  const { routeIndex, lockIndex, missing } = readFocus(p, query)
  const route = p.routes[routeIndex] ? routeDetails(p, p.routes[routeIndex]) : undefined
  const pr = route?.pull ?? p.pulls[0]
  const stop = route?.locks[lockIndex]
  const { projects, releases, merged } = stats(p)
  const identifier = pr ? `${pr.repo.split('/')[1]} #${pr.number}` : 'No PR in sample'
  const version = route ? `${route.pkg.name}@${route.release.version}` : 'Unconfirmed'
  const destination = stop ? `${stop.repo} ${revision(stop)}` : 'No verified lock'
  const note = missing
    ? 'Shared route unavailable  /  Showing current result'
    : p.previous
      ? `Prior scan  /  ${p.checkedAt.slice(0, 10)}  /  Refresh incomplete`
      : ''
  const stamp = stampText(p, p.routes[routeIndex])
  const reach = `${projects} ${releases > 1 ? 'project' : 'downstream project'}${projects === 1 ? '' : 's'}${releases > 1 ? ' across releases' : ''}`
  return {
    number: passportNumber(p, routeIndex),
    projects,
    releases,
    merged,
    identifier,
    version,
    destination,
    note,
    stamp,
    reach,
  }
}

export function cardArtwork(p: Passport, query: URLSearchParams, hash: Uint8Array) {
  const s = summary(p, query)
  const columns = [
    ['PULL REQUEST', s.identifier],
    ['NPM RELEASE', s.version],
    ['LOCKED IN', s.destination],
  ]
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="270" viewBox="0 0 800 270" role="img" aria-label="PR Passport for @${xmlEscape(p.author)}">
    <rect width="800" height="270" rx="20" fill="${paper}"/>
    <path d="M580 0v270" stroke="#364761" stroke-width="2" stroke-dasharray="4 6"/>
    <g transform="translate(29 22) scale(.63)">${mark(0, 0)}</g>${label(58, 41, 'PR Passport', 18, snow, true)}
    ${label(548, 40, s.number, 13, gray, false, 1, 'end')}
    ${label(29, 95, `@${p.author}`, nameSize(p.author, 513, 36), snow, true)}
    ${label(29, 125, `${s.merged} merged PR${s.merged === 1 ? '' : 's'} checked / ${s.releases} release${s.releases === 1 ? '' : 's'} / ${s.releases > 1 ? `${s.projects} project${s.projects === 1 ? '' : 's'} total` : s.reach}`, 14, blue)}
    <path d="M29 151h518" stroke="#364761"/>
    ${columns.map(([key, value], i) => label(29 + i * 168, 177, key, 11, gray, false, 1) + label(29 + i * 168, 202, clip(value, i === 2 ? 23 : 18), value.length > 19 ? 13 : 14, i === 2 && s.projects ? peach : snow)).join('')}
    ${label(29, 244, s.note || `GitHub + npm   /   ${p.coverage.projects} projects indexed   /   ${p.coverage.updatedAt.slice(0, 10)}`, 13, gray)}
    ${seal(690, 113, 0.76, s.stamp)}${barcode(hash, 626, 218)}
  </svg>`
}

export function socialArtwork(
  p: Passport,
  s: ReturnType<typeof summary>,
  globe: string,
  hash: Uint8Array,
  fonts = '',
) {
  const stops = [
    ['PULL REQUEST', s.identifier],
    ['PUBLISHED ON NPM', s.version],
    ['LOCKFILE SNAPSHOT', s.destination],
  ]
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="630">
    ${fonts}
    <rect width="1200" height="630" fill="#060e1e"/>
    <image x="700" y="-27" width="600" height="600" opacity=".84" xlink:href="data:image/png;base64,${globe}"/>
    <path d="M643 368Q906 -123 1157 190M821 223Q927 105 1196 315" fill="none" stroke="#ff9a64" stroke-width="3" stroke-dasharray="8 8"/>
    ${mark(60, 51)}${label(108, 82, 'PR Passport', 33, snow, true)}
    ${label(336, 79, s.number, 18, gray, false, 1)}
    ${label(57, 198, `@${p.author}`, nameSize(p.author, 650, 76), snow, true, -1)}
    ${label(60, 258, s.projects ? s.reach : 'Open source contributions', 40, peach, true)}
    ${label(60, 313, `${s.merged} merged PR${s.merged === 1 ? '' : 's'} checked   /   ${s.releases} npm release${s.releases === 1 ? '' : 's'}`, 22, gray)}
    <rect x="39" y="381" width="1122" height="208" rx="18" fill="#101d34" stroke="#344b68" stroke-width="2"/>
    <path d="M75 425H805" stroke="#7299ce" stroke-width="2" stroke-dasharray="6 7"/>
    ${stops
      .map(
        ([k, v], i) =>
          `<circle cx="${75 + 342 * i}" cy="425" r="8" fill="${i === 2 ? peach : blue}" stroke="#101d34" stroke-width="3"/>` +
          label(70 + i * 342, 467, k, 15, gray, false, 2) +
          label(70 + i * 342, 504, clip(v, i === 2 ? 28 : 23), 22, snow),
      )
      .join('')}
    ${label(70, 559, s.note || `${p.coverage.projects} projects indexed   /   ${p.coverage.updatedAt.slice(0, 10)}   /   Lockfile evidence only`, 16, gray)}
    <circle cx="991" cy="233" r="134" fill="#091427" stroke="#304c77" stroke-width="2"/>
    ${seal(991, 233, 1.11, s.stamp)}
    ${barcode(hash, 990, 536)}
  </svg>`
}
