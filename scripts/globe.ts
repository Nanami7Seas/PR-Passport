import { mkdirSync, writeFileSync } from 'node:fs'
import { Resvg } from '@resvg/resvg-js'
import { geoContains, geoGraticule, geoOrthographic, geoPath } from 'd3-geo'
import sharp from 'sharp'
import { feature } from 'topojson-client'
import land from 'world-atlas/land-110m.json' with { type: 'json' }

// Natural Earth land, rendered once so browsers need no map library or tile service.
const topology = land as unknown as Parameters<typeof feature>[0]
const earth = feature(topology, topology.objects.land)
const project = geoOrthographic().translate([300, 300]).scale(298).rotate([21, -24, -14])
const path = geoPath(project)
const dots: string[] = []
for (let y = 2; y < 600; y += 4.05) {
  for (let x = 2; x < 600; x += 4.05) {
    const depth = Math.sqrt(1 - ((x - 300) ** 2 + (y - 300) ** 2) / 298 ** 2)
    if (!depth) continue
    const coord = project.invert?.([x, y])
    if (!coord || !geoContains(earth, coord)) continue
    const light = Math.max(0.1, Math.min(1, 1.05 - y / 820 + 0.1 * Math.sin(x * 144 + y * 23)))
    dots.push(
      `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(0.75 + 0.65 * depth).toFixed(2)}" opacity="${light.toFixed(2)}"/>`,
    )
  }
}
const graticule = path(geoGraticule().step([15, 15])())
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
<defs>
  <radialGradient id="sea" cx=".44" cy=".3" r=".7">
    <stop stop-color="#123568"/><stop offset=".54" stop-color="#0b2147"/><stop offset="1" stop-color="#070e20"/>
  </radialGradient>
  <radialGradient id="haze">
    <stop offset=".79" stop-color="#3e8efa" stop-opacity="0"/>
    <stop offset=".97" stop-color="#448cfc" stop-opacity=".17"/>
    <stop offset="1" stop-color="#93d1ff" stop-opacity=".6"/>
  </radialGradient>
  <linearGradient id="light" x2=".3" y2="1">
    <stop stop-color="#84ccff"/><stop offset=".64" stop-color="#5398f8"/><stop offset="1" stop-color="#2863a8"/>
  </linearGradient>
</defs>
<circle cx="300" cy="300" r="298" fill="url(#sea)"/>
<path d="${graticule}" stroke="#5097ef" stroke-opacity=".32" fill="none" stroke-width=".65"/>
<path d="${path(earth)}" fill="#2663b6" opacity=".22"/>
<g fill="#72b7ff">${dots.join('')}</g>
<circle cx="300" cy="300" r="298" fill="url(#haze)" stroke="url(#light)" stroke-width="1.4"/>
</svg>`
mkdirSync('public', { recursive: true })
const pixels = new Resvg(svg, { fitTo: { mode: 'width', value: 1320 } }).render().asPng()
writeFileSync(
  'public/globe.png',
  await sharp(pixels).png({ palette: true, effort: 8, colours: 256, dither: 0.15 }).toBuffer(),
)
