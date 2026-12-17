// robots.txt (User-agent: *) and Cloudflare Pages _redirects matching.
const esc = (s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')

export function parseRobots(text) {
  const disallow = []
  let inStar = false
  let prevWasAgent = false
  for (const raw of (text || '').split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim()
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line)
    if (!m) continue
    const key = m[1].toLowerCase()
    if (key === 'user-agent') {
      inStar = prevWasAgent ? inStar || m[2] === '*' : m[2] === '*'
      prevWasAgent = true
      continue
    }
    prevWasAgent = false
    if (inStar && key === 'disallow' && m[2]) {
      const anchored = m[2].endsWith('$')
      const body = esc(anchored ? m[2].slice(0, -1) : m[2]).replace(/\\?\*/g, '.*')
      disallow.push(new RegExp('^' + body + (anchored ? '$' : '')))
    }
  }
  return (pathAndQuery) => disallow.some((re) => re.test(pathAndQuery))
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])

/** Returns (pathname) => bool for redirect sources; 200 rewrites are not redirects. */
export function parseRedirects(text) {
  const rules = []
  for (const raw of (text || '').split(/\r?\n/)) {
    const [from, to, status] = raw.replace(/#.*/, '').trim().split(/\s+/)
    if (!from || !to || !from.startsWith('/')) continue
    if (!REDIRECT_STATUSES.has(status ? Number(status) : 302)) continue
    const re = esc(from).replace(/\\?\*/g, '.*').replace(/:[A-Za-z_]\w*/g, '[^/]+')
    rules.push(new RegExp('^' + re + '$'))
  }
  return (p) => {
    const bare = p.length > 1 ? p.replace(/\/$/, '') : p
    return rules.some((re) => re.test(p) || re.test(bare))
  }
}
