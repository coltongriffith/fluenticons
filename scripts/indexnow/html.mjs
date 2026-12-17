// Minimal, dependency-free HTML helpers tuned for the prerendered Nuxt pages.
import { sha256 } from './common.mjs'

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'])

export function decode(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

export const textOf = (html) => decode(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim()

export function attr(tag, name) {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag)
  return m ? decode(m[1] ?? m[2] ?? m[3]) : null
}

export function canonicalOf(html) {
  for (const tag of html.match(/<link\b[^>]*>/gi) || []) {
    if (/^canonical$/i.test(attr(tag, 'rel') || '')) return attr(tag, 'href')
  }
  return null
}

export function isNoindex(html) {
  return (html.match(/<meta\b[^>]*>/gi) || []).some(
    (t) => /^(robots|googlebot)$/i.test(attr(t, 'name') || '') && /noindex/i.test(attr(t, 'content') || ''),
  )
}

export const titleOf = (html) => textOf((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || [, ''])[1])

export function mainOf(html) {
  const m = /<main\b[^>]*>([\s\S]*)<\/main>/i.exec(html)
  return m ? m[1] : null
}

/** Remove every element carrying `data-hidden-in`, honoring nesting of same-named tags. */
function removeHidden(html) {
  const open = /<([a-zA-Z][\w-]*)\b[^>]*\sdata-hidden-in\b[^>]*>/
  for (let m; (m = open.exec(html)); ) {
    const name = m[1].toLowerCase()
    let end = m.index + m[0].length
    if (!VOID.has(name) && !m[0].endsWith('/>')) {
      const tags = new RegExp(`<(/?)${name}\\b[^>]*>`, 'gi')
      tags.lastIndex = end
      let depth = 1
      for (let t; depth && (t = tags.exec(html)); ) {
        depth += t[1] ? -1 : t[0].endsWith('/>') ? 0 : 1
        end = t.index + t[0].length
      }
    }
    html = html.slice(0, m.index) + html.slice(end)
  }
  return html
}

const normalizeRef = (s) => s.replace(/\/_nuxt\/[^\s"'<>]*/g, '/_nuxt/*').replace(/buildId\s*[:=]\s*["'][^"']*["']/g, 'buildId')

/** Meaningful content of <main>: visible text plus img src / a href references. */
export function meaningfulMain(main) {
  let h = main
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|noscript)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<a\b(?=[^>]*\srel\s*=\s*["'][^"']*\bsponsored\b)[^>]*>[\s\S]*?<\/a\s*>/gi, '')
  h = removeHidden(h)
  const refs = []
  for (const t of h.match(/<(img|a)\b[^>]*>/gi) || []) {
    const v = attr(t, /^<img/i.test(t) ? 'src' : 'href')
    if (v) refs.push(normalizeRef(v))
  }
  return { text: normalizeRef(textOf(h)), refs }
}

export function pageDigest(title, h1, main) {
  const { text, refs } = meaningfulMain(main)
  return sha256(JSON.stringify({ title, h1, text, refs }))
}

export const firstH1 = (main) => {
  const m = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(main)
  return m ? textOf(m[1]) : ''
}
