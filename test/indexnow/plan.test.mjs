import './guard.mjs'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { makePlan } from '../../scripts/indexnow/plan.mjs'
import { clone, manifestOf, routes, tmp } from './fixtures.mjs'

const H = 'fluenticons.co'
const u = (r) => `https://${H}${r}`
const plan = (prev, curr, o = {}) => makePlan({ host: H, prev, curr, revision: 'r2', ...o })
const base = () => manifestOf(H, { routes: routes(40) }, 'r1')
const submitted = (p) => p.submit.map((s) => s.url)

test('no baseline: initializes and submits nothing', () => {
  const p = plan(null, base())
  assert.equal(p.submit.length, 0)
  assert.equal(p.reason, 'baseline initialized')
})

test('identical generation with different buildId and chunk hashes queues nothing', () => {
  const p = plan(base(), manifestOf(H, { routes: routes(40), build: 'zzz' }, 'r2'))
  assert.equal(p.submit.length, 0)
  assert.equal(p.totals.changed + p.totals.added, 0)
})

test('one content edit queues exactly that URL with digests', () => {
  const prev = base()
  const curr = manifestOf(H, { routes: routes(40, { '/icon/p3/': { body: 'edited' } }) }, 'r2')
  const p = plan(prev, curr)
  assert.deepEqual(submitted(p), [u('/icon/p3/')])
  assert.equal(p.submit[0].reason, 'changed')
  assert.equal(p.submit[0].prevDigest, prev.pages[u('/icon/p3/')].digest)
  assert.equal(p.submit[0].currDigest, curr.pages[u('/icon/p3/')].digest)
})

test('newly added page is queued as added', () => {
  const p = plan(base(), manifestOf(H, { routes: routes(40, { '/icon/new/': {} }) }, 'r2'))
  assert.deepEqual(p.submit.map((s) => [s.url, s.reason]), [[u('/icon/new/'), 'added']])
})

test('sponsor-only edit, and global header/footer-only change queue nothing', () => {
  const sponsor = routes(40, { '/icon/p1/': { sponsor: 'Totally different sponsor copy' } })
  assert.equal(plan(base(), manifestOf(H, { routes: sponsor }, 'r2')).submit.length, 0)
  const all = routes(40)
  for (const k of Object.keys(all)) all[k] = { header: 'New nav', footer: 'New footer 2027' }
  assert.equal(plan(base(), manifestOf(H, { routes: all }, 'r2'), { maxChangedFraction: 1 }).submit.length, 0)
})

test('redirect source, noindex, disallowed and non-canonical pages are never queued', () => {
  const prev = manifestOf(H, { routes: routes(40, { '/old/a/': {}, '/hid/': {}, '/priv/x/': {}, '/alias/': {} }), robots: 'User-agent: *\nDisallow: /priv/\n' }, 'r1')
  const curr = manifestOf(H, {
    routes: routes(40, { '/old/a/': { body: 'x' }, '/hid/': { body: 'x', noindex: true }, '/priv/x/': { body: 'x' }, '/alias/': { body: 'x', canonical: u('/icon/p0/') }, '/icon/ok/': {} }),
    robots: 'User-agent: *\nDisallow: /priv/\n',
  }, 'r2')
  // 5 candidates of 44 previous URLs: allow it
  const p = plan(prev, curr, { maxChangedFraction: 0.5 })
  assert.deepEqual(submitted(p), [u('/icon/ok/')])
  assert.equal(p.excluded.redirect, 1)
  assert.equal(p.excluded.noindex, 1)
  assert.equal(p.excluded.disallowed, 1)
  assert.equal(p.excluded.non_canonical, undefined) // already excluded at manifest level, never a candidate
})

test('non-page, blocked-path and file URLs in a hand-edited manifest are excluded', () => {
  const prev = base()
  const curr = clone(prev)
  for (const r of ['/api/x/', '/mcp/', '/_nuxt/a/', '/search/', '/file.json', '/noslash']) {
    curr.pages[u(r)] = { canonical: u(r), digest: 'd', title: '', h1: '', noindex: false, disallowed: false, redirect: false }
  }
  const p = plan(prev, curr, { maxChangedFraction: 0.5 })
  assert.equal(p.submit.length, 0)
  assert.equal(p.excluded.blocked_path, 4)
  assert.equal(p.excluded.not_a_page, 2)
})

test('wrong host, preview host and arbitrary host fail closed', () => {
  const b = base()
  assert.throws(() => makePlan({ host: 'seo-pr91.fluenticons-3.pages.dev', prev: null, curr: b, revision: 'r' }), /allowlist/)
  assert.throws(() => makePlan({ host: 'example.com', prev: null, curr: b, revision: 'r' }), /allowlist/)
  assert.throws(() => makePlan({ host: 'materialicons.co', prev: null, curr: b, revision: 'r' }), /manifest host/)
})

test('mixed hosts and deceptive hosts inside a manifest fail closed', () => {
  for (const bad of ['https://fluenticons.co.evil.com/x/', 'https://evil.com/fluenticons.co/', 'https://seo-pr91.fluenticons-3.pages.dev/', 'https://materialicons.co/x/']) {
    const curr = base()
    curr.pages[bad] = { ...curr.pages[u('/')], canonical: bad }
    assert.throws(() => plan(base(), curr), /mixed hosts|invalid URL/, bad)
  }
})

test('duplicate canonical routes fail closed', () => {
  const curr = base()
  curr.pages[u('/dup/')] = { ...curr.pages[u('/icon/p0/')] } // canonical points at /icon/p0/, not excluded
  assert.throws(() => plan(base(), curr), /duplicate canonical/)
  const dupSitemap = { ...base(), duplicates: [u('/')] }
  assert.throws(() => plan(base(), dupSitemap), /duplicate/)
})

test('partial builds fail closed', () => {
  const spec = routes(40)
  for (let i = 0; i < 30; i++) spec[`/icon/p${i}/`] = null // sitemap lists them, files are missing
  const partial = manifestOf(H, { routes: spec }, 'r2')
  assert.equal(partial.pages[u('/icon/p0/')].excluded, 'missing_file')
  assert.throws(() => plan(base(), partial), /shrank/)
  const tiny = { ...base(), pages: { [u('/')]: base().pages[u('/')] }, urlCount: 1 }
  assert.throws(() => plan(base(), tiny), /shrank/)
  assert.throws(() => plan(base(), { ...base(), pages: {}, urlCount: 0 }), /no usable|shrank/)
})

test('mass change fails closed and plans nothing', () => {
  const spec = routes(40)
  for (let i = 0; i < 20; i++) spec[`/icon/p${i}/`] = { body: 'sitewide rewrite' }
  assert.throws(() => plan(base(), manifestOf(H, { routes: spec }, 'r2')), /mass change/)
  // an operator can raise the limit explicitly
  assert.equal(plan(base(), manifestOf(H, { routes: spec }, 'r2'), { maxChangedFraction: 0.6, canary: 5 }).submit.length, 5)
})

test('malformed data and wrong version fail closed', () => {
  const b = base()
  for (const curr of [null, 'x', [], { ...b, version: 2 }, { ...b, pages: null }, { ...b, pages: { [u('/')]: { canonical: u('/') } } }, { ...b, pages: { [u('/')]: 5 } }]) {
    assert.throws(() => plan(b, curr))
  }
  assert.throws(() => plan({ ...b, version: 9 }, b), /version/)
  assert.throws(() => plan({ ...b, host: 'materialicons.co' }, b), /host/)
  assert.throws(() => plan(b, b, { canary: 10001 }), /canary/)
  assert.throws(() => plan(b, b, { canary: 0 }), /canary/)
})

test('rollback: current equals an older manifest -> digests differ and are planned (within limits)', () => {
  const older = base()
  const newer = manifestOf(H, { routes: routes(40, { '/icon/p5/': { body: 'v2' } }) }, 'r2')
  const p = makePlan({ host: H, prev: newer, curr: older, revision: 'r3' })
  assert.deepEqual(submitted(p), [u('/icon/p5/')])
  assert.equal(p.submit[0].reason, 'changed')
})

test('removals go to manual review only, never the queue', () => {
  const spec = routes(40)
  delete spec['/icon/p7/']
  const p = plan(base(), manifestOf(H, { routes: spec }, 'r2'))
  assert.equal(p.submit.length, 0)
  assert.deepEqual(p.removals_for_manual_review, [u('/icon/p7/')])
})

test('output is sorted, deduplicated, truncated to canary', () => {
  const spec = routes(40)
  for (const i of [9, 2, 31, 5]) spec[`/icon/p${i}/`] = { body: 'e' }
  const p = plan(base(), manifestOf(H, { routes: spec }, 'r2'), { canary: 3, maxChangedFraction: 0.5 })
  assert.deepEqual(submitted(p), [u('/icon/p2/'), u('/icon/p31/'), u('/icon/p5/')])
  assert.equal(p.truncated, 1)
  assert.equal(p.totals.queued, 4)
})

test('CLI: state makes repeated runs queue nothing new and lists undelivered URLs again; baseline initializes state; failures write empty plan and exit 1', () => {
  const dir = tmp()
  const cli = path.resolve('scripts/indexnow/plan.mjs')
  const w = (n, m) => (fs.writeFileSync(path.join(dir, n), JSON.stringify(m)), path.join(dir, n))
  const prev = w('prev.json', base())
  const curr = w('curr.json', manifestOf(H, { routes: routes(40, { '/icon/p3/': { body: 'edited' } }) }, 'r2'))
  const run = (args) => spawnSync('node', [cli, '--host', H, '--revision', 'r2', '--state', path.join(dir, 'state'), ...args], { encoding: 'utf8' })

  const b = run(['--prev', 'none', '--curr', prev, '--out', path.join(dir, 'p0.json')])
  assert.equal(b.status, 0)
  assert.match(b.stdout, /baseline initialized/)
  assert.ok(JSON.parse(fs.readFileSync(path.join(dir, 'state', `${H}.json`), 'utf8')).baseline)

  const first = run(['--prev', prev, '--curr', curr, '--out', path.join(dir, 'p1.json')])
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'p1.json'), 'utf8')).submit.length, 1)
  assert.match(first.stdout, /no network/)
  const stateFile = path.join(dir, 'state', `${H}.json`)
  const setStatus = (status) => {
    const st = JSON.parse(fs.readFileSync(stateFile, 'utf8'))
    for (const e of Object.values(st.entries)) e.status = status
    fs.writeFileSync(stateFile, JSON.stringify(st))
  }
  const again = (n) => {
    const r = run(['--prev', prev, '--curr', curr, '--out', path.join(dir, `p${n}.json`)])
    assert.equal(r.status, 0, r.stderr)
    return JSON.parse(fs.readFileSync(path.join(dir, `p${n}.json`), 'utf8'))
  }
  // Not yet delivered (never sent, rate limited, server error): a fresh plan lists it again, once.
  for (const status of ['planned', 'rate_limited', 'server_error']) {
    setStatus(status)
    const p = again(2)
    assert.equal(p.submit.length, 1, status)
    assert.deepEqual(p.retrying, { [status]: 1 })
    assert.equal(Object.keys(JSON.parse(fs.readFileSync(stateFile, 'utf8')).entries).length, 1, 'no duplicate state entry')
    assert.equal(JSON.parse(fs.readFileSync(stateFile, 'utf8')).entries[Object.keys(JSON.parse(fs.readFileSync(stateFile, 'utf8')).entries)[0]].status, status, 'status kept')
  }
  // Delivered or under manual review: never listed again.
  for (const status of ['accepted', 'received_pending_validation', 'ambiguous', 'sending', 'key_invalid']) {
    setStatus(status)
    const p = again(2)
    assert.equal(p.submit.length, 0, status)
    assert.equal(p.excluded.already_sent_or_in_review, 1, status)
  }

  const bad = run(['--prev', prev, '--curr', w('bad.json', { version: 1, host: H }), '--out', path.join(dir, 'p3.json')])
  assert.equal(bad.status, 1)
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'p3.json'), 'utf8')).submit, [])
  fs.writeFileSync(path.join(dir, 'junk.json'), '{nope')
  assert.equal(run(['--prev', prev, '--curr', path.join(dir, 'junk.json')]).status, 1)
  assert.equal(spawnSync('node', [cli, '--host', 'evil.com', '--prev', 'none', '--curr', curr, '--revision', 'x']).status, 1)
})

test('a --prev path that does not exist fails instead of starting a new baseline', () => {
  const dir = tmp()
  const curr = path.join(dir, 'curr.json')
  fs.writeFileSync(curr, JSON.stringify(base()))
  const r = spawnSync(process.execPath, ['scripts/indexnow/plan.mjs', '--host', H, '--prev', path.join(dir, 'typo.json'), '--curr', curr, '--revision', 'r2'], { encoding: 'utf8' })
  assert.notEqual(r.status, 0)
  assert.match(r.stderr + r.stdout, /--prev none/)
})
