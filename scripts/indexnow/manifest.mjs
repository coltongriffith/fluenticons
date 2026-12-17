#!/usr/bin/env node
// Build a content manifest for one built site. Reads only local files.
import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { ToolError, assertAllowedHost, atomicWrite, isMain, runCli, sortedObject, urlPath } from './common.mjs'
import { canonicalOf, firstH1, isNoindex, mainOf, pageDigest, titleOf } from './html.mjs'
import { parseRedirects, parseRobots } from './rules.mjs'

const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '')

export function buildManifest({ host, dist, revision, generatedAt = new Date().toISOString() }) {
  assertAllowedHost(host)
  const sitemap = read(path.join(dist, 'sitemap.xml'))
  if (!sitemap) throw new ToolError(`no sitemap.xml in ${dist}`)
  const disallowed = parseRobots(read(path.join(dist, 'robots.txt')))
  const isRedirect = parseRedirects(read(path.join(dist, '_redirects')))

  const locs = [...sitemap.matchAll(/<loc>\s*([\s\S]*?)\s*<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, '&'))
  const pages = {}
  const rejected = []
  const duplicates = []
  const root = path.resolve(dist)

  for (const loc of locs) {
    let p
    try {
      p = urlPath(host, loc)
    } catch (e) {
      rejected.push({ loc, reason: e.message })
      continue
    }
    if (pages[loc]) {
      duplicates.push(loc)
      continue
    }
    const entry = { canonical: null, digest: null, title: '', h1: '', noindex: false, disallowed: disallowed(p), redirect: isRedirect(p) }
    pages[loc] = entry
    const file = path.resolve(root, '.' + p, 'index.html')
    if (!file.startsWith(root + path.sep)) {
      entry.excluded = 'path_escape'
      continue
    }
    const html = read(file)
    if (!fs.existsSync(file)) entry.excluded = 'missing_file'
    else if (!html.trim()) entry.excluded = 'empty_file'
    else {
      const main = mainOf(html)
      entry.canonical = canonicalOf(html)
      entry.noindex = isNoindex(html)
      entry.title = titleOf(html)
      if (main === null) entry.excluded = 'no_main'
      else {
        entry.h1 = firstH1(main)
        entry.digest = pageDigest(entry.title, entry.h1, main)
        if (entry.canonical !== loc) entry.excluded = entry.canonical ? 'non_canonical' : 'no_canonical'
      }
    }
  }
  const out = { version: 1, host, revision, generatedAt, urlCount: Object.keys(pages).length, pages: sortedObject(pages) }
  if (rejected.length) out.rejected = rejected
  if (duplicates.length) out.duplicates = duplicates
  return out
}

function checkOut(out, dist) {
  const abs = path.resolve(out)
  const parts = abs.split(path.sep)
  if (parts.includes('public') || parts.includes('dist') || abs.startsWith(path.resolve(dist) + path.sep)) {
    throw new ToolError(`refusing to write manifest inside a public/dist tree: ${abs}`)
  }
  return abs
}

export async function main(argv = process.argv.slice(2)) {
  const { values: v } = parseArgs({ args: argv, options: { host: { type: 'string' }, dist: { type: 'string' }, revision: { type: 'string' }, out: { type: 'string' } } })
  if (!v.host || !v.dist || !v.revision || !v.out) throw new ToolError('usage: manifest.mjs --host <h> --dist <dir> --revision <sha> --out <file>')
  const out = checkOut(v.out, v.dist)
  const m = buildManifest({ host: v.host, dist: v.dist, revision: v.revision })
  if (m.rejected || m.duplicates) {
    throw new ToolError(`sitemap problems: ${m.rejected?.length || 0} rejected, ${m.duplicates?.length || 0} duplicate URLs; e.g. ${JSON.stringify((m.rejected || m.duplicates).slice(0, 3))}`)
  }
  atomicWrite(out, JSON.stringify(m, null, 1) + '\n')
  const counts = {}
  for (const p of Object.values(m.pages)) if (p.excluded) counts[p.excluded] = (counts[p.excluded] || 0) + 1
  console.log(`manifest ${m.host}@${m.revision}: ${m.urlCount} urls, excluded ${JSON.stringify(counts)} -> ${out}`)
}

if (isMain(import.meta.url)) await runCli(main)
