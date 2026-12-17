// Phase 1 transport: can only talk to a loopback mock. There is intentionally no live path.
import http from 'node:http'
import { ToolError } from './common.mjs'

export const LIVE_DISABLED = 'live IndexNow sending is disabled in this phase'

export function assertMockEndpoint(endpoint) {
  let u
  try {
    u = new URL(endpoint)
  } catch {
    throw new ToolError(LIVE_DISABLED)
  }
  const ok = u.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(u.hostname) && /^\d+$/.test(u.port) && !u.username && !u.password
  if (!ok) throw new ToolError(LIVE_DISABLED)
  return u
}

export const STATUS_MAP = { 200: 'accepted', 202: 'received_pending_validation', 400: 'bad_request', 403: 'key_invalid', 422: 'url_or_key_mismatch', 429: 'rate_limited' }

export function classify(httpStatus) {
  if (STATUS_MAP[httpStatus]) return STATUS_MAP[httpStatus]
  return httpStatus >= 500 && httpStatus < 600 ? 'server_error' : 'unexpected_status'
}

/** POST JSON to the mock. Resolves {status, retryAfter}; timeouts/resets resolve {ambiguous:true} and are never retried. */
export function postJson(endpoint, body, { timeoutMs = 10000 } = {}) {
  const u = assertMockEndpoint(endpoint)
  const data = Buffer.from(JSON.stringify(body), 'utf8')
  return new Promise((resolve) => {
    let done = false
    const finish = (r) => !done && ((done = true), resolve(r))
    const req = http.request(
      { hostname: u.hostname, port: u.port, path: u.pathname + u.search, method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': data.length } },
      (res) => {
        res.resume()
        res.on('end', () => finish({ status: res.statusCode, retryAfter: res.headers['retry-after'] ?? null }))
        res.on('error', (e) => finish({ ambiguous: true, error: e.code || 'error' }))
        res.on('aborted', () => finish({ ambiguous: true, error: 'aborted' }))
      },
    )
    req.setTimeout(timeoutMs, () => {
      finish({ ambiguous: true, error: 'timeout' })
      req.destroy()
    })
    req.on('error', (e) => finish({ ambiguous: true, error: e.code || 'error' }))
    req.end(data)
  })
}
