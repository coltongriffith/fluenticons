// Tiny synthetic site builder. Everything is hand-written; nothing is copied from real traffic.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { buildManifest } from '../../scripts/indexnow/manifest.mjs'

export const tmp = (prefix = 'indexnow-') => fs.mkdtempSync(path.join(os.tmpdir(), prefix))

export function pageHtml(host, route, o = {}) {
  const url = o.canonical ?? `https://${host}${route}`
  const build = o.build ?? 'b1'
  return `<!DOCTYPE html><html><head><title>${o.title ?? 'Page ' + route}</title>
<link rel="canonical" href="${url}">${o.noindex ? '<meta name="robots" content="noindex, follow">' : ''}
<script>window.__NUXT__={buildId:"${build}"}</script><script src="/_nuxt/entry.${build}.js"></script></head>
<body><header>${o.header ?? 'Global header'}</header>
${o.noMain ? '<div>no main</div>' : `<main class="x"><nav aria-label="Breadcrumb"><a href="/">Home</a></nav>
<h1>${o.h1 ?? 'Heading ' + route}</h1><!-- comment ${build} --><p>${o.body ?? 'Body text for ' + route}</p>
<img src="/_nuxt/img.${build}.png"><a href="/_nuxt/chunk.${build}.js">chunk</a>
<div data-hidden-in="lg"><div>inner</div>${o.hidden ?? 'hidden-v1'}</div>
<a href="https://sponsor.example/?c=1" rel="sponsored noopener"><b>${o.sponsor ?? 'Sponsor card v1'}</b></a>
<noscript>${build}</noscript></main>`}
<footer>${o.footer ?? 'Global footer'}</footer></body></html>`
}

/** spec: { routes: {'/a/': opts|null|'empty'}, robots, redirects, extraLocs: [] } */
export function makeSite(host, spec) {
  const dist = tmp('indexnow-dist-')
  const locs = []
  for (const [route, o] of Object.entries(spec.routes)) {
    locs.push(`https://${host}${route}`)
    if (o === null) continue // sitemap lists it but file is missing
    const file = path.join(dist, route, 'index.html')
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, o === 'empty' ? '' : pageHtml(host, route, { build: spec.build, ...o }))
  }
  locs.push(...(spec.extraLocs ?? []))
  fs.writeFileSync(path.join(dist, 'sitemap.xml'), `<?xml version="1.0"?><urlset>${locs.map((l) => `<url><loc>${l}</loc></url>`).join('')}</urlset>`)
  fs.writeFileSync(path.join(dist, 'robots.txt'), spec.robots ?? 'User-agent: *\nDisallow: /*?q=\n')
  fs.writeFileSync(path.join(dist, '_redirects'), spec.redirects ?? '/old/* /new/:splat 301\n')
  return dist
}

export const routes = (n, over = {}) => ({ '/': {}, ...Object.fromEntries(Array.from({ length: n }, (_, i) => [`/icon/p${i}/`, {}])), ...over })

export function manifestOf(host, spec, revision = 'r1') {
  return buildManifest({ host, dist: makeSite(host, spec), revision })
}

export const clone = (o) => JSON.parse(JSON.stringify(o))
