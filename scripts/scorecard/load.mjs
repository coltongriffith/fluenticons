// Loading + validation of exports (CSV + <file>.meta.json sidecar). Offline, node: built-ins only.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseTable } from './csv.mjs';

export const SITES = ['fluenticons.co', 'materialicons.co', 'lucideicons.co'];
export class ScorecardError extends Error {}
export const fail = (m) => { throw new ScorecardError(m); };

const GA_COUNTS = ['activeUsers', 'returningUsers', 'sessions', 'engagedSessions', 'screenPageViews', 'eventCount', 'totalUsers', 'sponsorClicks'];
export const SPEC = {
  ga4_site_totals: { src: 'ga4', req: ['activeUsers', 'sessions', 'engagedSessions', 'screenPageViews'], opt: ['returningUsers'], dims: [] },
  ga4_events: { src: 'ga4', req: ['eventName', 'eventCount'], opt: ['totalUsers', 'sessions'], dims: ['eventName'] },
  ga4_sponsor: { src: 'ga4', req: ['eventName', 'sponsor', 'placement', 'ad_id', 'eventCount'], opt: ['totalUsers'], dims: ['eventName', 'sponsor', 'placement', 'ad_id'] },
  ga4_channels: { src: 'ga4', req: ['sessions', 'engagedSessions'], oneOf: ['sessionDefaultChannelGroup', 'sessionSourceMedium'], opt: ['sponsorClicks'], dims: [] },
  ga4_useful_sessions: { src: 'ga4', req: ['sessions', 'definition'], opt: [], dims: ['definition'] },
  gsc_pages: { src: 'gsc', req: ['page', 'clicks', 'impressions'], opt: ['ctr', 'position', 'query'], dims: ['page'], optDims: ['query'] },
  gsc_queries: { src: 'gsc', req: ['query', 'clicks', 'impressions'], opt: ['ctr', 'position', 'page'], dims: ['query'], optDims: ['page'] },
  bing_pages: { src: 'bing', req: ['page', 'clicks', 'impressions'], opt: [], dims: ['page'] },
};
const NUM_COLS = new Set([...GA_COUNTS, 'sessions', 'clicks', 'impressions']);
const REQUIRED_DIMS = new Set(['eventName', 'page', 'query']); // may not be empty

// ---- value parsing ---------------------------------------------------------
export function parseDate(s, what) {
  let t = String(s ?? '').trim();
  if (/^\d{8}$/.test(t)) t = `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6)}`; // GA4 YYYYMMDD
  const ms = Date.parse(`${t}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t) || isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== t) fail(`${what}: invalid date "${s}"`);
  return t;
}
export const dayNum = (d) => Date.parse(`${d}T00:00:00Z`) / 864e5;
export const daysBetween = (a, b) => dayNum(b) - dayNum(a) + 1; // inclusive of both ends
export const addDays = (d, n) => new Date((dayNum(d) + n) * 864e5).toISOString().slice(0, 10);

// "" -> null (unavailable, NOT zero); "12,345" -> 12345; negatives / non-integers rejected for counts.
export function parseNum(raw, what, { int = true } = {}) {
  const s = String(raw ?? '').trim().replace(/,/g, '');
  if (s === '') return null;
  if (!/^-?\d+(\.\d+)?$/.test(s)) fail(`${what}: non-numeric value "${raw}"`);
  const n = Number(s);
  if (n < 0) fail(`${what}: negative value "${raw}"`);
  if (int && !Number.isInteger(n)) fail(`${what}: non-integer count "${raw}"`);
  return n;
}

// CTR column -> fractions. Percent if any cell has "%" or any bare value is > 1; else decimal.
export function parseCtrColumn(cells, what = 'ctr') {
  const t = cells.map((c) => String(c ?? '').trim());
  const nums = t.map((c) => (c === '' ? null : parseNum(c.replace('%', ''), what, { int: false })));
  const pct = t.some((c) => c.endsWith('%')) || nums.some((n) => n !== null && n > 1);
  const out = nums.map((n) => (n === null ? null : pct ? n / 100 : n));
  if (out.some((n) => n !== null && n > 1)) fail(`${what}: CTR above 100%`);
  return out;
}

export const hostOf = (u) => { try { return new URL(u).hostname; } catch { return null; } };

// ---- single export ----------------------------------------------------------
export function loadDataset(csvPath) {
  const metaPath = `${csvPath}.meta.json`;
  if (!existsSync(metaPath)) fail(`${csvPath}: missing sidecar ${metaPath}`);
  let meta;
  try { meta = JSON.parse(readFileSync(metaPath, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { fail(`${metaPath}: invalid JSON (${e.message})`); }
  const spec = SPEC[meta.report] ?? fail(`${metaPath}: unknown report "${meta.report}"`);
  if (meta.source !== spec.src) fail(`${metaPath}: report ${meta.report} requires source "${spec.src}", got "${meta.source}"`);
  if (!SITES.includes(meta.domain)) fail(`${metaPath}: domain "${meta.domain}" is not one of ${SITES.join(', ')}`);
  const prop = String(meta.property ?? '');
  if (meta.source === 'ga4') { if (!/^\d+$/.test(prop)) fail(`${metaPath}: GA4 property must be a numeric id, got "${prop}"`); }
  else if (![meta.domain, `sc-domain:${meta.domain}`, `https://${meta.domain}/`].includes(prop)) fail(`${metaPath}: property "${prop}" does not match domain ${meta.domain}`);
  meta.start = parseDate(meta.start, `${metaPath} start`);
  meta.end = parseDate(meta.end, `${metaPath} end`);
  if (meta.start > meta.end) fail(`${metaPath}: start ${meta.start} is after end ${meta.end}`);
  if (!['day', 'period'].includes(meta.grain)) fail(`${metaPath}: grain must be "day" or "period"`);
  if (!meta.timezone) fail(`${metaPath}: timezone is required`);

  let table;
  try { table = parseTable(readFileSync(csvPath, 'utf8')); } catch (e) { fail(`${csvPath}: ${e.message}`); }
  const dm = meta.dimension_map ?? {};
  const unmapped = table.header.filter((h) => h.startsWith('customEvent:') && !(h in dm));
  if (unmapped.length) fail(`${csvPath}: unmapped custom dimension column(s): ${unmapped.join(', ')} (declare them in dimension_map)`);
  const cols = table.header.map((h) => dm[h] ?? h);
  const dup = cols.find((c, i) => cols.indexOf(c) !== i);
  if (dup) fail(`${csvPath}: column "${dup}" appears twice (after dimension_map)`);
  const missing = spec.req.filter((c) => !cols.includes(c));
  if (missing.length) fail(`${csvPath}: missing required column(s): ${missing.join(', ')}`);
  if (spec.oneOf && !spec.oneOf.some((c) => cols.includes(c))) fail(`${csvPath}: needs one of ${spec.oneOf.join(' / ')}`);
  if (meta.grain === 'day' && !cols.includes('date')) fail(`${csvPath}: daily export needs a "date" column`);

  const dims = [...spec.dims, ...(spec.optDims ?? []).filter((c) => cols.includes(c)), ...(spec.oneOf ?? []).filter((c) => cols.includes(c))];
  const idx = Object.fromEntries(cols.map((c, i) => [c, i]));
  const ctr = 'ctr' in idx ? parseCtrColumn(table.rows.map((r) => r[idx.ctr])) : null;
  const seen = new Set(), days = new Set(), rows = [];
  table.rows.forEach((r, i) => {
    const at = `${csvPath} row ${i + 2}`, o = {};
    if (meta.grain === 'day') {
      o.date = parseDate(r[idx.date], at);
      if (o.date < meta.start || o.date > meta.end) fail(`${at}: date ${o.date} is outside declared range ${meta.start}..${meta.end}`);
      days.add(o.date);
    }
    for (const d of dims) {
      o[d] = r[idx[d]].trim();
      if (REQUIRED_DIMS.has(d) && o[d] === '') fail(`${at}: empty ${d}`);
    }
    const key = [o.date ?? '', ...dims.map((d) => o[d])].join('\u0001');
    if (seen.has(key)) fail(`${at}: duplicate key (${[o.date, ...dims.map((d) => o[d])].filter((x) => x !== undefined).join(' | ') || 'whole period'})`);
    seen.add(key);
    for (const c of cols) if (NUM_COLS.has(c)) o[c] = parseNum(r[idx[c]], `${at} ${c}`);
    if ('position' in idx) o.position = parseNum(r[idx.position], `${at} position`, { int: false });
    if (ctr) o.ctr = ctr[i];
    if (meta.source !== 'ga4' && 'page' in o && hostOf(o.page) !== meta.domain) fail(`${at}: page "${o.page}" is not on exact domain ${meta.domain}`);
    rows.push(o);
  });
  return { file: csvPath, meta, report: meta.report, source: meta.source, cols, dims, rows, days };
}

// ---- one comparison window (a directory) -----------------------------------
export function rangesOf(days) { // sorted ISO days -> ["a..b", "c"]
  const out = [];
  for (let i = 0; i < days.length;) {
    let j = i;
    while (j + 1 < days.length && dayNum(days[j + 1]) === dayNum(days[j]) + 1) j++;
    out.push(i === j ? days[i] : `${days[i]}..${days[j]}`);
    i = j + 1;
  }
  return out;
}

export function loadWindow(dir) {
  if (!existsSync(dir)) fail(`${dir}: directory not found`);
  const files = readdirSync(dir).filter((f) => f.endsWith('.csv')).sort();
  if (!files.length) fail(`${dir}: no .csv exports found`);
  const datasets = files.map((f) => loadDataset(join(dir, f)));
  const m0 = datasets[0].meta, props = {}, seen = new Set(), warnings = [], gaps = [];
  for (const d of datasets) {
    const m = d.meta, id = `${m.domain}/${d.report}`;
    if (m.grain !== m0.grain) fail(`${dir}: mixed grains in one window (${m0.grain} vs ${m.grain} in ${d.file})`);
    if (m.start !== m0.start || m.end !== m0.end) fail(`${dir}: ${d.file} covers ${m.start}..${m.end}, expected ${m0.start}..${m0.end}`);
    if (m.timezone !== m0.timezone) fail(`${dir}: mixed timezones (${m0.timezone} vs ${m.timezone})`);
    if (seen.has(id)) fail(`${dir}: duplicate export for ${id}`);
    seen.add(id);
    if (d.source === 'ga4') {
      if (props[m.domain] && props[m.domain] !== String(m.property)) fail(`${dir}: ${m.domain} has two GA4 properties (${props[m.domain]}, ${m.property})`);
      props[m.domain] = String(m.property);
    }
    if (m.grain === 'day') {
      const missing = [];
      for (let t = m.start; t <= m.end; t = addDays(t, 1)) if (!d.days.has(t)) missing.push(t);
      if (missing.length) {
        gaps.push({ domain: m.domain, report: d.report, missing });
        warnings.push(`Coverage gap: ${m.domain} ${d.report} has no rows for ${missing.length} day(s): ${rangesOf(missing).join(', ')} (not padded with zeros)`);
      }
    }
  }
  return { dir, start: m0.start, end: m0.end, days: daysBetween(m0.start, m0.end), grain: m0.grain, timezone: m0.timezone, datasets, props, gaps, warnings };
}

export function checkComparison(cur, prev, windowN) {
  if (cur.grain !== prev.grain) fail(`mixed grains in one comparison: current is "${cur.grain}", previous is "${prev.grain}"`);
  if (cur.timezone !== prev.timezone) fail(`timezones differ: ${cur.timezone} vs ${prev.timezone}`);
  if (cur.start <= prev.end && prev.start <= cur.end) fail(`periods overlap: ${prev.start}..${prev.end} and ${cur.start}..${cur.end}`);
  if (cur.days !== prev.days) fail(`periods have unequal length: current ${cur.days} day(s), previous ${prev.days} day(s)`);
  if (prev.start > cur.start) fail('previous window must be earlier than current window');
  for (const d of SITES) if (cur.props[d] && prev.props[d] && cur.props[d] !== prev.props[d]) fail(`${d}: GA4 property changed between windows (${prev.props[d]} -> ${cur.props[d]})`);
  if (windowN) {
    for (const [n, w] of [['current', cur], ['previous', prev]]) {
      if (w.days !== windowN) fail(`--window ${windowN}: ${n} window has ${w.days} day(s)`);
      if (w.gaps.length) fail(`--window ${windowN}: ${n} window is not full (${w.gaps.length} export(s) with missing days)`);
    }
  }
}
