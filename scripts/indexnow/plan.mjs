#!/usr/bin/env node
// Offline dry-run planner: compares two manifests and lists URLs that may be submitted. Never touches the network.
import fs from 'node:fs'
import { parseArgs } from 'node:util'
import { MAX_URLS_PER_REQUEST, ToolError, assertAllowedHost, atomicWrite, isMain, readJson, runCli, sortedObject, unqueueableReason, urlPath } from './common.mjs'
import { RETRYABLE, entryKey, loadState, saveState, withLock } from './state.mjs'

export function validateManifest(m, host, label) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) throw new ToolError(`${label}: not a manifest object`)
  if (m.version !== 1) throw new ToolError(`${label}: unsupported version ${m.version}`)
  if (m.host !== host) throw new ToolError(`${label}: manifest host ${m.host} != ${host}`)
  if (!m.pages || typeof m.pages !== 'object' || Array.isArray(m.pages)) throw new ToolError(`${label}: pages missing`)
  if (m.rejected?.length) throw new ToolError(`${label}: manifest recorded rejected sitemap URLs`)
  if (m.duplicates?.length) throw new ToolError(`${label}: duplicate sitemap URLs`)
  const seen = new Map()
  for (const [url, p] of Object.entries(m.pages)) {
    try {
      urlPath(host, url)
    } catch {
      throw new ToolError(`${label}: mixed hosts or invalid URL in manifest: ${url}`)
    }
    if (!p || typeof p !== 'object' || typeof p.canonical !== 'string' && !p.excluded) throw new ToolError(`${label}: malformed entry for ${url}`)
    if (!p.excluded) {
      if (typeof p.digest !== 'string' || !p.digest) throw new ToolError(`${label}: missing digest for ${url}`)
      if (seen.has(p.canonical)) throw new ToolError(`${label}: duplicate canonical URL ${p.canonical}`)
      seen.set(p.canonical, url)
    }
  }
  return Object.entries(m.pages).filter(([, p]) => !p.excluded).length
}

const bump = (o, k) => (o[k] = (o[k] || 0) + 1)

/** Pure planning step. Throws ToolError to fail closed. */
export function makePlan({ host, prev, curr, revision, maxChangedFraction = 0.2, canary = 10, generatedAt = new Date().toISOString() }) {
  assertAllowedHost(host)
  if (!Number.isInteger(canary) || canary < 1 || canary > MAX_URLS_PER_REQUEST) throw new ToolError(`--canary must be 1..${MAX_URLS_PER_REQUEST}`)
  if (!(maxChangedFraction > 0 && maxChangedFraction <= 1)) throw new ToolError('--max-changed-fraction must be in (0,1]')
  const currUsable = validateManifest(curr, host, 'current manifest')
  if (currUsable < 1) throw new ToolError('current manifest has no usable URLs')
  const base = { host, revision, prevRevision: prev?.revision ?? null, generatedAt }

  if (!prev) {
    return { ...base, reason: 'baseline initialized', submit: [], removals_for_manual_review: [], excluded: {}, truncated: 0, totals: { currUrls: currUsable, queued: 0, submitted: 0 } }
  }
  const prevUsable = validateManifest(prev, host, 'previous manifest')
  if (currUsable < prevUsable * 0.5) throw new ToolError(`current manifest shrank suspiciously: ${currUsable} usable URLs vs ${prevUsable} previously`)

  const usable = (m, u) => (m.pages[u] && !m.pages[u].excluded ? m.pages[u] : null)
  const candidates = []
  for (const url of Object.keys(curr.pages)) {
    const c = usable(curr, url)
    if (!c) continue
    const p = usable(prev, url)
    if (!p) candidates.push({ url, reason: 'added', prevDigest: null, currDigest: c.digest })
    else if (p.digest !== c.digest) candidates.push({ url, reason: 'changed', prevDigest: p.digest, currDigest: c.digest })
  }
  if (prevUsable && candidates.length / prevUsable > maxChangedFraction) {
    throw new ToolError(`mass change: ${candidates.length} of ${prevUsable} previous URLs changed or added (> ${maxChangedFraction}); manual review required`)
  }
  const removals = Object.keys(prev.pages).filter((u) => usable(prev, u) && !curr.pages[u]).sort()

  const excluded = {}
  const queue = []
  for (const cand of candidates) {
    const p = curr.pages[cand.url]
    const why = p.canonical !== cand.url ? 'non_canonical' : p.noindex ? 'noindex' : p.disallowed ? 'disallowed' : p.redirect ? 'redirect' : unqueueableReason(urlPath(host, cand.url))
    if (why) bump(excluded, why)
    else queue.push(cand)
  }
  queue.sort((a, b) => (a.url < b.url ? -1 : 1))
  const submit = queue.slice(0, canary)
  return {
    ...base,
    submit,
    removals_for_manual_review: removals,
    excluded: sortedObject(excluded),
    truncated: queue.length - submit.length,
    totals: { prevUrls: prevUsable, currUrls: currUsable, added: candidates.filter((c) => c.reason === 'added').length, changed: candidates.filter((c) => c.reason === 'changed').length, removed: removals.length, queued: queue.length, submitted: submit.length },
  }
}

/**
 * Record new entries as planned. Entries already in state are dropped once
 * delivered or under manual review, but kept while still undelivered
 * (planned, rate_limited, server_error), so re-running the plan can't strand them.
 */
export function applyState(plan, stateDir) {
  return withLock(stateDir, plan.host, async () => {
    const state = loadState(stateDir, plan.host)
    const now = plan.generatedAt
    if (plan.reason === 'baseline initialized') {
      state.baseline ??= { revision: plan.revision, at: now }
    } else {
      const fresh = []
      for (const s of plan.submit) {
        const k = entryKey(plan.revision, s.url, s.currDigest)
        const e = state.entries[k]
        if (e && RETRYABLE.has(e.status)) {
          fresh.push(s)
          bump(plan.retrying ??= {}, e.status)
        } else if (e) bump(plan.excluded, 'already_sent_or_in_review')
        else {
          fresh.push(s)
          state.entries[k] = { url: s.url, revision: plan.revision, digest: s.currDigest, status: 'planned', plannedAt: now, updatedAt: now }
        }
      }
      plan.submit = fresh
      plan.excluded = sortedObject(plan.excluded)
      plan.totals.submitted = fresh.length
    }
    saveState(stateDir, state)
    return plan
  })
}

export async function main(argv = process.argv.slice(2)) {
  const { values: v } = parseArgs({
    args: argv,
    options: { host: { type: 'string' }, prev: { type: 'string' }, curr: { type: 'string' }, revision: { type: 'string' }, out: { type: 'string' }, state: { type: 'string' }, 'max-changed-fraction': { type: 'string', default: '0.2' }, canary: { type: 'string', default: '10' } },
  })
  if (!v.host || !v.prev || !v.curr || !v.revision) throw new ToolError('usage: plan.mjs --host <h> --prev <manifest|none> --curr <manifest> --revision <sha> [--out plan.json] [--state dir] [--max-changed-fraction 0.2] [--canary 10]')
  let plan
  try {
    assertAllowedHost(v.host)
    const prev = v.prev === 'none' ? null : tryReadPrev(v.prev)
    const curr = readJson(v.curr)
    plan = makePlan({ host: v.host, prev, curr, revision: v.revision, maxChangedFraction: Number(v['max-changed-fraction']), canary: Number(v.canary) })
    if (v.state) plan = await applyState(plan, v.state)
  } catch (e) {
    // Always overwrite --out with an empty failure plan so a stale plan can never be sent.
    if (v.out) atomicWrite(v.out, JSON.stringify({ host: v.host, revision: v.revision, error: e.message, submit: [], removals_for_manual_review: [] }, null, 2) + '\n')
    throw e
  }
  if (v.out) atomicWrite(v.out, JSON.stringify(plan, null, 2) + '\n')
  summarize(plan)
}

// "none" is the only way to say there is no baseline: a mistyped path fails
// instead of quietly starting over.
function tryReadPrev(file) {
  if (!fs.existsSync(file)) throw new ToolError(`--prev ${file} not found (pass --prev none when there is no baseline yet)`)
  return readJson(file)
}

function summarize(p) {
  const out = [`plan ${p.host}@${p.revision} (prev ${p.prevRevision ?? 'none'})`]
  if (p.reason) out.push(`  ${p.reason}: 0 URLs planned`)
  else {
    const t = p.totals
    out.push(`  added ${t.added}, changed ${t.changed}, removed ${t.removed} (manual review only)`, `  queued ${t.queued}, planned now ${p.submit.length}, truncated ${p.truncated}`, `  excluded ${JSON.stringify(p.excluded)}`, ...(p.retrying ? [`  still undelivered from earlier runs, listed again ${JSON.stringify(p.retrying)}`] : []))
    for (const s of p.submit) out.push(`  + ${s.reason} ${s.url}`)
  }
  out.push('  dry run: nothing was sent; no network access was used.')
  console.log(out.join('\n'))
}

if (isMain(import.meta.url)) await runCli(main)
