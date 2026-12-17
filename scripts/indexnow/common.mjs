// Shared helpers for the offline IndexNow tooling. No network access here.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export const ALLOWED_HOSTS = Object.freeze(['fluenticons.co', 'materialicons.co', 'lucideicons.co'])
export const MAX_URLS_PER_REQUEST = 10000
export const BLOCKED_FIRST_SEGMENTS = ['api', 'mcp', '_nuxt', 'search', 'filter', 'filters']

export class ToolError extends Error {}

export const sha256 = (s) => createHash('sha256').update(s).digest('hex')

export const isMain = (metaUrl) => process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === metaUrl

export function assertAllowedHost(host) {
  if (!ALLOWED_HOSTS.includes(host)) throw new ToolError(`host not in allowlist: ${host}`)
  return host
}

/**
 * Strictly validate `https://<host>/<path>`. Returns the pathname or throws ToolError.
 * Rejects other hosts, userinfo, ports, query, fragment, backslashes, dot segments, empty segments.
 */
export function urlPath(host, raw) {
  assertAllowedHost(host)
  const prefix = `https://${host}/`
  if (typeof raw !== 'string' || !raw.startsWith(prefix)) throw new ToolError(`url not on https://${host}/: ${raw}`)
  const rest = raw.slice(prefix.length)
  if (/[?#@\\\s:]/.test(rest.replace(/%[0-9a-f]{2}/gi, ''))) throw new ToolError(`url has forbidden characters: ${raw}`)
  const segs = rest.split('/')
  segs.pop() // last piece is '' for pages
  if (segs.some((s) => s === '' || /^(\.|%2e){1,2}$/i.test(s))) throw new ToolError(`url has empty or dot segments: ${raw}`)
  const u = new URL(raw)
  if (u.hostname !== host || u.port || u.username || u.password || u.search || u.hash) throw new ToolError(`url rejected: ${raw}`)
  return '/' + rest
}

/** Why a (valid) page URL must never be queued, or null. */
export function unqueueableReason(urlPathname) {
  if (!urlPathname.endsWith('/')) return 'not_a_page'
  const first = urlPathname.split('/')[1]
  if (BLOCKED_FIRST_SEGMENTS.includes(first)) return 'blocked_path'
  return null
}

export function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (e) {
    throw new ToolError(`cannot read JSON ${file}: ${e.message}`)
  }
}

export function atomicWrite(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(tmp, text)
  fs.renameSync(tmp, file)
}

export function sortedObject(o) {
  return Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]))
}

/** Run CLI main(); print errors and exit non-zero on ToolError. */
export async function runCli(main) {
  try {
    process.exitCode = (await main()) ?? 0
  } catch (e) {
    console.error(`error: ${e instanceof ToolError ? e.message : e.stack}`)
    process.exitCode = 1
  }
}
