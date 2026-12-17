#!/usr/bin/env node
// Offline sender demo: delivers a plan to a LOOPBACK MOCK only. Receipt (200/202) is not indexing.
import crypto from 'node:crypto'
import fs from 'node:fs'
import { parseArgs } from 'node:util'
import { MAX_URLS_PER_REQUEST, ToolError, assertAllowedHost, isMain, readJson, runCli, urlPath } from './common.mjs'
import { entryKey, loadState, saveState, withLock } from './state.mjs'
import { LIVE_DISABLED, assertMockEndpoint, classify, postJson } from './transport.mjs'

const NEVER_RESEND = new Set(['accepted', 'received_pending_validation', 'ambiguous', 'sending'])
const RETRYABLE = new Set(['planned', 'rate_limited', 'server_error'])

export const fingerprint = (key) => crypto.createHash('sha256').update(key).digest('hex').slice(0, 8)

export function readKey(file) {
  const key = fs.readFileSync(file, 'utf8').trim()
  if (!/^[A-Za-z0-9-]{8,128}$/.test(key)) throw new ToolError('key file must hold an 8-128 char [A-Za-z0-9-] key')
  return key
}

function retryAfterIso(header, now) {
  const secs = Number(header)
  if (header && Number.isFinite(secs)) return new Date(now + secs * 1000).toISOString()
  const t = Date.parse(header)
  return new Date(Number.isNaN(t) ? now + 60000 : t).toISOString()
}

export async function sendPlan({ plan, stateDir, endpoint, keyFile, timeoutMs, log = console.log, now = () => Date.now() }) {
  assertMockEndpoint(endpoint)
  if (plan.error) throw new ToolError(`plan is a failure plan: ${plan.error}`)
  assertAllowedHost(plan.host)
  for (const s of plan.submit) urlPath(plan.host, s.url)
  const key = readKey(keyFile)
  return withLock(stateDir, plan.host, async () => {
    const state = loadState(stateDir, plan.host)
    const todo = []
    for (const s of plan.submit) {
      const k = entryKey(plan.revision, s.url, s.currDigest)
      const e = (state.entries[k] ??= { url: s.url, revision: plan.revision, digest: s.currDigest, status: 'planned', plannedAt: new Date(now()).toISOString() })
      if (NEVER_RESEND.has(e.status)) log(`skip ${s.url}: already ${e.status}${e.status === 'ambiguous' ? ' (manual review)' : ''}`)
      else if (!RETRYABLE.has(e.status)) log(`skip ${s.url}: ${e.status} needs manual review`)
      else if (e.retryAfterAt && Date.parse(e.retryAfterAt) > now()) log(`skip ${s.url}: rate limited until ${e.retryAfterAt}`)
      else todo.push(k)
    }
    const counts = {}
    const setAll = (keys, patch) => {
      for (const k of keys) Object.assign(state.entries[k], patch, { updatedAt: new Date(now()).toISOString() })
      saveState(stateDir, state)
    }
    log(`key fingerprint ${fingerprint(key)}; ${todo.length} URL(s) to send to mock`)
    for (let i = 0; i < todo.length; i += MAX_URLS_PER_REQUEST) {
      const batch = todo.slice(i, i + MAX_URLS_PER_REQUEST)
      setAll(batch, { status: 'sending' }) // durable before the request: a crash leaves it unsendable
      const body = { host: plan.host, key, keyLocation: `https://${plan.host}/${key}.txt`, urlList: batch.map((k) => state.entries[k].url) }
      const r = await postJson(endpoint, body, { timeoutMs })
      if (r.ambiguous) {
        setAll(batch, { status: 'ambiguous', error: r.error })
        counts.ambiguous = (counts.ambiguous || 0) + batch.length
        log(`ambiguous result (${r.error}) for ${batch.length} URL(s): NOT retried; manual review required`)
        break
      }
      const status = classify(r.status)
      setAll(batch, { status, httpStatus: r.status, ...(status === 'rate_limited' ? { retryAfterAt: retryAfterIso(r.retryAfter, now()) } : {}) })
      counts[status] = (counts[status] || 0) + batch.length
      log(`HTTP ${r.status} -> ${status} for ${batch.length} URL(s)`)
      if (status !== 'accepted' && status !== 'received_pending_validation') break
    }
    saveState(stateDir, state)
    log(`summary ${JSON.stringify(counts)}. Note: receipt is not indexing; IndexNow only notifies, it does not guarantee crawling or inclusion.`)
    return counts
  })
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  const { values: v } = parseArgs({ args: argv, options: { plan: { type: 'string' }, state: { type: 'string' }, endpoint: { type: 'string' }, 'key-file': { type: 'string' }, live: { type: 'boolean' }, 'timeout-ms': { type: 'string', default: '10000' } } })
  if (v.live) throw new ToolError(LIVE_DISABLED)
  if (env.CI || env.GITHUB_ACTIONS) throw new ToolError('refusing to run when CI or GITHUB_ACTIONS is set')
  if (!v.endpoint) throw new ToolError(LIVE_DISABLED)
  assertMockEndpoint(v.endpoint)
  if (!v.plan || !v.state || !v['key-file']) throw new ToolError('usage: send.mjs --plan plan.json --state <dir> --endpoint http://127.0.0.1:<port> --key-file <file>')
  await sendPlan({ plan: readJson(v.plan), stateDir: v.state, endpoint: v.endpoint, keyFile: v['key-file'], timeoutMs: Number(v['timeout-ms']) })
}

if (isMain(import.meta.url)) await runCli(main)
