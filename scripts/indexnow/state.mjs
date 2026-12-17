// Durable per-host delivery state (<dir>/<host>.json) and an exclusive lock (<dir>/<host>.lock).
import fs from 'node:fs'
import path from 'node:path'
import { ToolError, assertAllowedHost, atomicWrite, readJson } from './common.mjs'

export const entryKey = (revision, url, digest) => `${revision}|${url}|${digest}`

// Entries not yet delivered: a later plan lists them again and the sender may
// retry them (send.mjs still waits out a Retry-After). Every other status is
// final or needs manual review.
export const RETRYABLE = new Set(['planned', 'rate_limited', 'server_error'])

export function loadState(dir, host) {
  assertAllowedHost(host)
  const file = path.join(dir, `${host}.json`)
  if (!fs.existsSync(file)) return { version: 1, host, entries: {} }
  const s = readJson(file)
  if (s.version !== 1 || s.host !== host || typeof s.entries !== 'object') throw new ToolError(`bad state file ${file}`)
  return s
}

export function saveState(dir, state) {
  atomicWrite(path.join(dir, `${state.host}.json`), JSON.stringify(state, null, 2) + '\n')
}

/** Exclusive-create lock. A stale lock (crashed run) must be removed manually. */
export async function withLock(dir, host, fn) {
  assertAllowedHost(host)
  fs.mkdirSync(dir, { recursive: true })
  const lock = path.join(dir, `${host}.lock`)
  let fd
  try {
    fd = fs.openSync(lock, 'wx')
  } catch (e) {
    if (e.code === 'EEXIST') throw new ToolError(`state is locked (${lock}); if no run is active, remove it manually`)
    throw e
  }
  fs.writeSync(fd, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }))
  fs.closeSync(fd)
  try {
    return await fn()
  } finally {
    fs.rmSync(lock, { force: true })
  }
}
