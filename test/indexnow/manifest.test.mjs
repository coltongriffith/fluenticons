import './guard.mjs'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { ALLOWED_HOSTS, urlPath } from '../../scripts/indexnow/common.mjs'
import { buildManifest } from '../../scripts/indexnow/manifest.mjs'
import { makeSite, manifestOf, routes, tmp } from './fixtures.mjs'

const H = 'fluenticons.co'
const digestOf = (m, r) => m.pages[`https://${H}${r}`].digest

test('allowlist is exactly the three hosts', () => {
  assert.deepEqual([...ALLOWED_HOSTS], ['fluenticons.co', 'materialicons.co', 'lucideicons.co'])
})

test('digest ignores buildId, hashed chunks, comments, sponsor text, hidden elements, header and footer', () => {
  const a = manifestOf(H, { routes: routes(3), build: 'AAA' })
  const b = manifestOf(H, { routes: routes(3, { '/icon/p0/': { sponsor: 'Other sponsor', hidden: 'hidden-v2', header: 'New header', footer: 'New footer' } }), build: 'BBB' })
  assert.equal(digestOf(a, '/icon/p0/'), digestOf(b, '/icon/p0/'))
  assert.deepEqual(Object.keys(a.pages), Object.keys(a.pages).sort())
})

test('digest changes on title, h1 and body', () => {
  const base = digestOf(manifestOf(H, { routes: routes(1) }), '/icon/p0/')
  for (const o of [{ title: 'New' }, { h1: 'New' }, { body: 'New body' }]) {
    assert.notEqual(digestOf(manifestOf(H, { routes: routes(1, { '/icon/p0/': o }) }), '/icon/p0/'), base)
  }
})

test('flags: noindex, robots disallow, redirect source, non-canonical, missing/empty/no-main', () => {
  const m = manifestOf(H, {
    routes: {
      '/': {}, '/n/': { noindex: true }, '/old/x/': {}, '/search/': {},
      '/alias/': { canonical: `https://${H}/other/` }, '/gone/': null, '/blank/': 'empty', '/nomain/': { noMain: true },
    },
    robots: 'User-agent: Googlebot\nDisallow: /\n\nUser-agent: *\nDisallow: /search/\nDisallow: /*.json$\n',
  })
  const p = (r) => m.pages[`https://${H}${r}`]
  assert.equal(p('/n/').noindex, true)
  assert.equal(p('/search/').disallowed, true)
  assert.equal(p('/').disallowed, false)
  assert.equal(p('/old/x/').redirect, true)
  assert.equal(p('/alias/').excluded, 'non_canonical')
  assert.equal(p('/gone/').excluded, 'missing_file')
  assert.equal(p('/blank/').excluded, 'empty_file')
  assert.equal(p('/nomain/').excluded, 'no_main')
  assert.equal(p('/').title, 'Page /')
  assert.equal(p('/').h1, 'Heading /')
})

test('robots wildcard and $ rules', () => {
  const m = manifestOf(H, { routes: { '/': {}, '/a/x.json/': {}, '/b/': {} }, robots: 'User-agent: *\nDisallow: /a/*\nDisallow: /b/$\n' })
  assert.equal(m.pages[`https://${H}/a/x.json/`].disallowed, true)
  assert.equal(m.pages[`https://${H}/b/`].disallowed, true)
  assert.equal(m.pages[`https://${H}/`].disallowed, false)
})

test('deceptive or unsafe sitemap locs are rejected, never mapped to files', () => {
  const bad = [
    'https://fluenticons.co.evil.com/x/', 'https://evil.com/fluenticons.co/', 'https://seo-pr91.fluenticons-3.pages.dev/', 'http://fluenticons.co/x/',
    'https://user@fluenticons.co/x/', 'https://fluenticons.co:8443/x/', 'https://fluenticons.co/x/?q=1', 'https://fluenticons.co/x/#h',
    'https://fluenticons.co/../etc/', 'https://fluenticons.co/a/%2e%2e/b/', 'https://fluenticons.co/a//b/', 'https://materialicons.co/x/',
  ]
  const dist = makeSite(H, { routes: { '/': {} }, extraLocs: bad })
  const m = buildManifest({ host: H, dist, revision: 'r' })
  assert.equal(m.rejected.length, bad.length)
  assert.deepEqual(Object.keys(m.pages), [`https://${H}/`])
  assert.throws(() => urlPath('example.com', 'https://example.com/'), /allowlist/)
  assert.throws(() => buildManifest({ host: 'seo-pr91.fluenticons-3.pages.dev', dist, revision: 'r' }), /allowlist/)
})

test('duplicate sitemap locs are recorded', () => {
  const dist = makeSite(H, { routes: { '/': {} }, extraLocs: [`https://${H}/`] })
  assert.deepEqual(buildManifest({ host: H, dist, revision: 'r' }).duplicates, [`https://${H}/`])
})

test('CLI writes a manifest, refuses public/dist output paths and bad hosts', () => {
  const dist = makeSite(H, { routes: routes(2) })
  const out = path.join(tmp(), 'm.json')
  const cli = path.resolve('scripts/indexnow/manifest.mjs')
  const stdout = execFileSync('node', [cli, '--host', H, '--dist', dist, '--revision', 'abc', '--out', out], { encoding: 'utf8' })
  assert.match(stdout, /3 urls/)
  const m = JSON.parse(fs.readFileSync(out, 'utf8'))
  assert.equal(m.version, 1)
  assert.equal(m.urlCount, 3)
  for (const badOut of [path.join(dist, 'm.json'), path.join(tmp(), 'public', 'm.json')]) {
    assert.equal(spawnSync('node', [cli, '--host', H, '--dist', dist, '--revision', 'a', '--out', badOut]).status, 1)
  }
  assert.equal(spawnSync('node', [cli, '--host', 'evil.com', '--dist', dist, '--revision', 'a', '--out', out]).status, 1)
})
