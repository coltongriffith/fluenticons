import { attempts } from './guard.mjs'
import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import test, { after } from 'node:test'
import { withLock } from '../../scripts/indexnow/state.mjs'
import { sendPlan } from '../../scripts/indexnow/send.mjs'
import { tmp } from './fixtures.mjs'

const H = 'fluenticons.co'
const KEY = 'abcd1234secretkey5678'
const cli = path.resolve('scripts/indexnow/send.mjs')

after(() => assert.deepEqual(attempts, [], 'no non-loopback connection may be attempted'))

function mock(handler) {
  const requests = []
  const server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      requests.push({ method: req.method, headers: req.headers, body: JSON.parse(body) })
      handler(req, res, requests.length)
    })
  })
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, requests, url: `http://127.0.0.1:${server.address().port}/indexnow` })))
}
const status = (code, headers = {}) => (_req, res) => (res.writeHead(code, headers), res.end())

function setup(n = 2, revision = 'r2') {
  const dir = tmp()
  const keyFile = path.join(dir, 'key.txt')
  fs.writeFileSync(keyFile, KEY + '\n')
  const plan = { host: H, revision, submit: Array.from({ length: n }, (_, i) => ({ url: `https://${H}/icon/p${i}/`, reason: 'changed', prevDigest: 'a', currDigest: `d${i}` })) }
  return { dir, keyFile, stateDir: path.join(dir, 'state'), plan }
}
const stateOf = (s) => JSON.parse(fs.readFileSync(path.join(s.stateDir, `${H}.json`), 'utf8'))
const statuses = (s) => Object.values(stateOf(s).entries).map((e) => e.status)

async function sendOnce(handler, s = setup(), opts = {}) {
  const m = await mock(handler)
  const logs = []
  try {
    await sendPlan({ plan: s.plan, stateDir: s.stateDir, endpoint: m.url, keyFile: s.keyFile, log: (l) => logs.push(l), ...opts })
  } finally {
    m.server.closeAllConnections()
    m.server.close()
  }
  return { m, s, logs }
}

const MAP = [[200, 'accepted'], [202, 'received_pending_validation'], [400, 'bad_request'], [403, 'key_invalid'], [422, 'url_or_key_mismatch'], [429, 'rate_limited'], [500, 'server_error'], [503, 'server_error']]
for (const [code, name] of MAP) {
  test(`HTTP ${code} maps to ${name}`, async () => {
    const { m, s, logs } = await sendOnce(status(code, code === 429 ? { 'Retry-After': '120' } : {}))
    assert.deepEqual(statuses(s), [name, name])
    const e = Object.values(stateOf(s).entries)[0]
    assert.ok(e.updatedAt && e.plannedAt)
    if (code === 429) assert.ok(Date.parse(e.retryAfterAt) > Date.now() + 100000)
    // request shape per IndexNow docs
    const r = m.requests[0]
    assert.equal(r.method, 'POST')
    assert.equal(r.headers['content-type'], 'application/json; charset=utf-8')
    assert.deepEqual(Object.keys(r.body).sort(), ['host', 'key', 'keyLocation', 'urlList'])
    assert.equal(r.body.host, H)
    assert.equal(r.body.urlList.length, 2)
    assert.match(logs.join('\n'), /receipt is not indexing/i)
  })
}

test('timeout is ambiguous, not retried, and blocks resend', async () => {
  const s = setup()
  const { m } = await sendOnce(() => {}, s, { timeoutMs: 100 }) // never responds
  assert.equal(m.requests.length, 1)
  assert.deepEqual(statuses(s), ['ambiguous', 'ambiguous'])
  const again = await sendOnce(status(200), s)
  assert.equal(again.m.requests.length, 0)
})

test('connection reset is ambiguous', async () => {
  const { s } = await sendOnce((req) => req.socket.destroy())
  assert.deepEqual(statuses(s), ['ambiguous', 'ambiguous'])
})

test('already accepted / pending entries are never re-sent; rate limited waits for Retry-After', async () => {
  const s = setup()
  await sendOnce(status(202), s)
  assert.equal((await sendOnce(status(200), s)).m.requests.length, 0)
  const s2 = setup()
  await sendOnce(status(429, { 'Retry-After': '3600' }), s2)
  const again = await sendOnce(status(200), s2)
  assert.equal(again.m.requests.length, 0)
  assert.match(again.logs.join('\n'), /rate limited until/)
  // after the window passes the entry may be sent once
  const later = await sendOnce(status(200), s2, { now: () => Date.now() + 2 * 3600 * 1000 })
  assert.equal(later.m.requests.length, 1)
  assert.deepEqual(statuses(s2), ['accepted', 'accepted'])
})

test('a new digest for the same URL is a new state key', async () => {
  const s = setup(1)
  await sendOnce(status(200), s)
  s.plan.submit[0].currDigest = 'different'
  assert.equal((await sendOnce(status(200), s)).m.requests.length, 1)
  assert.equal(Object.keys(stateOf(s).entries).length, 2)
  assert.ok(Object.keys(stateOf(s).entries).every((k) => k.startsWith('r2|https://')))
})

test('batches are capped at 10000 URLs per request', async () => {
  const s = setup(10001)
  const { m } = await sendOnce(status(200), s)
  assert.deepEqual(m.requests.map((r) => r.body.urlList.length), [10000, 1])
})

test('concurrent lock refusal; lock removed after normal run; no temp files left', async () => {
  const s = setup()
  await withLock(s.stateDir, H, async () => {
    await assert.rejects(sendOnce(status(200), s), /locked/)
    const lock = JSON.parse(fs.readFileSync(path.join(s.stateDir, `${H}.lock`), 'utf8'))
    assert.equal(lock.pid, process.pid)
  })
  await sendOnce(status(200), s)
  assert.deepEqual(fs.readdirSync(s.stateDir), [`${H}.json`])
})

test('key never appears in logs, state, or CLI output; only a fingerprint', async () => {
  const s = setup()
  const { logs } = await sendOnce(status(200), s)
  assert.ok(!logs.join('\n').includes(KEY))
  assert.ok(!fs.readFileSync(path.join(s.stateDir, `${H}.json`), 'utf8').includes(KEY))
  assert.match(logs.join('\n'), /fingerprint [0-9a-f]{8}/)

  const m = await mock(status(200))
  const planFile = path.join(s.dir, 'plan.json')
  fs.writeFileSync(planFile, JSON.stringify({ ...s.plan, revision: 'r9' }))
  const r = await promisify(execFile)('node', [cli, '--plan', planFile, '--state', s.stateDir, '--endpoint', m.url, '--key-file', s.keyFile], { encoding: 'utf8', env: { PATH: process.env.PATH } })
  m.server.close()
  assert.ok(!(r.stdout + r.stderr).includes(KEY))
  assert.equal(m.requests.length, 1)
})

test('live mode, non-mock endpoints and CI env are refused by the CLI', () => {
  const s = setup()
  const planFile = path.join(s.dir, 'plan.json')
  fs.writeFileSync(planFile, JSON.stringify(s.plan))
  const base = ['--plan', planFile, '--state', s.stateDir, '--key-file', s.keyFile]
  const run = (extra, env = {}) => spawnSync('node', [cli, ...base, ...extra], { encoding: 'utf8', env: { PATH: process.env.PATH, ...env } })
  for (const extra of [['--live'], ['--live', '--endpoint', 'http://127.0.0.1:1/'], ['--endpoint', 'https://api.indexnow.org/indexnow'], ['--endpoint', 'http://api.indexnow.org/indexnow'], ['--endpoint', 'http://127.0.0.1.evil.com:80/'], ['--endpoint', 'http://127.0.0.1/'], ['--endpoint', 'https://127.0.0.1:8443/'], []]) {
    const r = run(extra)
    assert.equal(r.status, 1, extra.join(' '))
    assert.match(r.stderr, /live IndexNow sending is disabled in this phase/)
  }
  for (const env of [{ CI: 'true' }, { GITHUB_ACTIONS: 'true' }]) {
    const r = run(['--endpoint', 'http://127.0.0.1:9/'], env)
    assert.equal(r.status, 1)
    assert.match(r.stderr, /CI or GITHUB_ACTIONS/)
  }
  assert.ok(!fs.existsSync(s.stateDir), 'refusals must not touch state')
})

test('failure plans, bad hosts, foreign URLs and bad key files are refused', async () => {
  const s = setup()
  const call = (plan, keyFile = s.keyFile) => sendPlan({ plan, stateDir: s.stateDir, endpoint: 'http://127.0.0.1:9/', keyFile, log() {} })
  await assert.rejects(call({ ...s.plan, error: 'mass change' }), /failure plan/)
  await assert.rejects(call({ ...s.plan, host: 'evil.com' }), /allowlist/)
  await assert.rejects(call({ ...s.plan, submit: [{ url: 'https://evil.com/x/', currDigest: 'd' }] }), /not on https/)
  fs.writeFileSync(path.join(s.dir, 'bad.txt'), 'short')
  await assert.rejects(call(s.plan, path.join(s.dir, 'bad.txt')), /key file/)
  await assert.rejects(sendPlan({ plan: s.plan, stateDir: s.stateDir, endpoint: 'https://api.indexnow.org/indexnow', keyFile: s.keyFile, log() {} }), /disabled in this phase/)
})
