// Metric computation: per site, pooled network, breakdowns. Never joins unrelated tables.
import { SITES, hostOf, fail } from './load.mjs';

export const UNKNOWN = 'unknown/(not set)';
export const ratio = (num, den, scale = 1) => (num == null || den == null || den === 0 ? null : (num / den) * scale);
const rat = (num, den, scale = 1) => {
  const ok = num != null && den != null && den > 0;
  return { v: ok ? ratio(num, den, scale) : null, num: ok ? num : null, den: ok ? den : null, scale, n: num != null && den != null ? den : null };
};
const sum = (rows, col) => (rows.length && rows.every((r) => r[col] != null) ? rows.reduce((a, r) => a + r[col], 0) : null);
const ds = (win, domain, report) => win.datasets.find((d) => d.meta.domain === domain && d.report === report);
export const unk = (v) => { const t = (v ?? '').trim(); return !t || /^(\(not set\)|\(none\)|not set|unknown)$/i.test(t) ? UNKNOWN : t; };

const G = (k, l, o = {}) => ({ k, l, g: 'ga4', f: 'int', t: 'count', ...o });
export const DEFS = [
  G('activeUsers', 'Active users', { t: 'users' }),
  G('returningUsers', 'Returning users', { t: 'users' }),
  G('sessions', 'Sessions'),
  G('engagedSessions', 'Engaged sessions'),
  G('engagementRate', 'Engagement rate (pooled engaged/sessions)', { t: 'ratio', f: 'pct', num: 'engagedSessions', den: 'sessions' }),
  G('pageviews', 'Pageviews'),
  G('search', 'Searches (search events)'),
  G('copy_icon', 'Copies: copy_icon events'),
  G('copy_code', 'Copies: copy_code events'),
  G('copies', 'Copies combined (icon + code events)'),
  G('download_icon', 'Downloads (download_icon events)'),
  G('sister_site_click', 'Cross-site: sister_site_click'),
  G('twin_click', 'Cross-site: twin_click'),
  G('sponsor_impression', 'Sponsor impressions (legacy)'),
  G('sponsor_viewable_impression', 'Sponsor viewable impressions (strict)'),
  G('sponsor_click', 'Sponsor clicks'),
  G('sponsor_house_click', 'House clicks (separate)'),
  G('legacyCtr', 'Sponsor CTR (legacy: clicks / legacy impressions)', { t: 'ratio', f: 'pct4', num: 'sponsor_click', den: 'sponsor_impression' }),
  G('clicksPer1k', 'Sponsor clicks per 1,000 sessions', { t: 'ratio', f: 'dec2', num: 'sponsor_click', den: 'sessions', scale: 1000 }),
  G('useful_visits', 'Useful visits (session-deduplicated export only)'),
];
export const GROUPS = { ga4: 'GA4', gscP: 'Search Console - pages', gscQ: 'Search Console - queries', bing: 'Bing Webmaster - pages' };
for (const g of ['gscP', 'gscQ', 'bing']) {
  const l = GROUPS[g].split(' - ')[0];
  DEFS.push(
    { k: `${g}_clicks`, l: `${l} clicks`, g, f: 'int', t: 'count' },
    { k: `${g}_impr`, l: `${l} impressions`, g, f: 'int', t: 'count' },
    { k: `${g}_ctr`, l: `${l} CTR (pooled clicks/impressions)`, g, f: 'pct', t: 'ratio', num: `${g}_clicks`, den: `${g}_impr` },
    { k: `${g}_pos`, l: `${l} avg position (impression-weighted)`, g, f: 'dec2', t: 'ratio' },
  );
}
const EVENTS = ['search', 'copy_icon', 'copy_code', 'download_icon', 'sister_site_click', 'twin_click', 'sponsor_impression', 'sponsor_viewable_impression', 'sponsor_click', 'sponsor_house_click'];

// Metric records for one site/window. v === null means "unavailable" (never 0).
export function siteRecs(win, domain, warn = () => {}) {
  const R = {}, set = (k, v) => (R[k] = { v, n: v });
  const tot = ds(win, domain, 'ga4_site_totals'), T = tot?.rows ?? [];
  for (const [k, col] of [['sessions', 'sessions'], ['engagedSessions', 'engagedSessions'], ['pageviews', 'screenPageViews']]) set(k, tot ? sum(T, col) : null);
  for (const col of ['activeUsers', 'returningUsers']) {
    let v = null;
    if (tot?.cols.includes(col)) {
      if (win.grain === 'period') v = T[0]?.[col] ?? null;
      else warn(`${col} exists only as daily rows; users are never summed across days, so the period value is unavailable`);
    }
    set(col, v);
  }
  const ev = ds(win, domain, 'ga4_events');
  for (const name of EVENTS) set(name, ev ? sum(ev.rows.filter((r) => r.eventName === name), 'eventCount') : null);
  set('copies', R.copy_icon.v != null && R.copy_code.v != null ? R.copy_icon.v + R.copy_code.v : null);
  const us = ds(win, domain, 'ga4_useful_sessions');
  if (us && new Set(us.rows.map((r) => r.definition)).size > 1) fail(`${us.file}: more than one "definition" value; supply one definition per export`);
  set('useful_visits', us ? sum(us.rows, 'sessions') : null);
  for (const [g, rep] of [['gscP', 'gsc_pages'], ['gscQ', 'gsc_queries'], ['bing', 'bing_pages']]) {
    const d = ds(win, domain, rep), ok = !!d && d.dims.length < 2; // page+query detail files are not totals
    set(`${g}_clicks`, ok ? sum(d.rows, 'clicks') : null);
    set(`${g}_impr`, ok ? sum(d.rows, 'impressions') : null);
    const pos = ok && d.cols.includes('position') && d.rows.length && d.rows.every((r) => r.position != null && r.impressions != null);
    R[`${g}_pos`] = pos ? rat(d.rows.reduce((a, r) => a + r.position * r.impressions, 0), R[`${g}_impr`].v) : { v: null };
  }
  for (const d of DEFS) if (d.num) R[d.k] = rat(R[d.num].v, R[d.den].v, d.scale ?? 1);
  return R;
}

// Network pooling over sites that can supply the metric. Ratios pool numerators/denominators.
export function pool(def, bySite) {
  let v = 0, num = 0, den = 0;
  const sites = [];
  for (const [d, R] of Object.entries(bySite)) {
    const r = R?.[def.k];
    if (def.t === 'ratio') { if (r?.num == null) continue; num += r.num; den += r.den; }
    else { if (r?.v == null) continue; v += r.v; }
    sites.push(d);
  }
  const out = { sites, partial: sites.length < SITES.length, v: null, n: null };
  if (def.t === 'users') out.notDeduplicated = true;
  if (!sites.length) return out;
  if (def.t === 'ratio') { out.v = ratio(num, den, def.scale ?? 1); out.n = den; } else out.n = out.v = v;
  return out;
}

// ---- breakdowns (only from the export that contains the exact combination) -----
const SPONSOR_FIELDS = { sponsor_impression: 'imp', sponsor_viewable_impression: 'via', sponsor_click: 'clk', sponsor_house_click: 'house' };
export function sponsorBreakdown(win, domain, dimNames) {
  const d = ds(win, domain, 'ga4_sponsor');
  if (!d) return null;
  const present = new Set(d.rows.map((r) => SPONSOR_FIELDS[r.eventName]).filter(Boolean));
  const map = new Map(), bad = new Map();
  for (const r of d.rows) {
    const f = SPONSOR_FIELDS[r.eventName];
    if (!f) continue;
    const dims = dimNames.map((k) => unk(r[k])), key = dims.join(' | ');
    if (!map.has(key)) map.set(key, { dims, ...Object.fromEntries(Object.values(SPONSOR_FIELDS).map((x) => [x, present.has(x) ? 0 : null])) });
    if (r.eventCount == null) bad.set(`${key}\u0001${f}`, true);
    else map.get(key)[f] += r.eventCount;
  }
  for (const k of bad.keys()) { const [key, f] = k.split('\u0001'); map.get(key)[f] = null; }
  return { map };
}
export function channelBreakdown(win, domain) {
  const d = ds(win, domain, 'ga4_channels');
  if (!d) return null;
  const col = d.dims[0], map = new Map();
  for (const r of d.rows) {
    const e = map.get(r[col]) ?? map.set(r[col], { dims: [r[col]], ses: 0, eng: 0, clk: d.cols.includes('sponsorClicks') ? 0 : null }).get(r[col]);
    for (const [f, c] of [['ses', 'sessions'], ['eng', 'engagedSessions'], ['clk', 'sponsorClicks']]) if (e[f] != null) e[f] = r[c] == null ? null : e[f] + r[c];
  }
  return { map, col };
}
const cell = (bd, key, f) => (!bd ? { s: 'no_export' } : !bd.map.has(key) ? { s: 'not_running' } : bd.map.get(key)[f] == null ? { s: 'unavailable' } : { s: 'ok', v: bd.map.get(key)[f] });
const derive = (n, d, scale = 1) => (n.s === 'ok' && d.s === 'ok' && d.v > 0 ? { s: 'ok', v: (n.v / d.v) * scale } : { s: n.s !== 'ok' ? n.s : d.s !== 'ok' ? d.s : 'unavailable' });
const rank = (dims) => (dims.includes(UNKNOWN) ? 2 : dims.includes('house') ? 1 : 0);

// A key present in one window only is "not running" in the other (NOT zero).
export function compareBreakdowns(cb, pb, fields, derived = []) {
  const keys = new Map();
  for (const bd of [cb, pb]) bd?.map.forEach((e, k) => keys.set(k, e.dims));
  return [...keys].sort(([a, da], [b, db]) => rank(da) - rank(db) || a.localeCompare(b)).map(([key, dims]) => {
    const o = { dims };
    for (const f of fields) o[f] = { current: cell(cb, key, f), previous: cell(pb, key, f) };
    for (const [name, n, d, scale] of derived) o[name] = { current: derive(o[n].current, o[d].current, scale), previous: derive(o[n].previous, o[d].previous, scale) };
    return o;
  });
}

// Exact query and/or page row (GSC), reported apart from property totals.
export function exactRow(win, { query, page }) {
  const out = {};
  for (const d of win.datasets) {
    if (d.source !== 'gsc') continue;
    if (page && hostOf(page) !== d.meta.domain) continue;
    const need = [query && 'query', page && 'page'].filter(Boolean);
    if (!need.every((c) => d.cols.includes(c)) || d.dims.length !== need.length) continue;
    const r = d.rows.find((x) => (!query || x.query === query) && (!page || x.page === page));
    if (r) out[d.meta.domain] = { clicks: r.clicks, impressions: r.impressions, ctr: ratio(r.clicks, r.impressions), position: r.position ?? null };
  }
  return out;
}

// ---- report ------------------------------------------------------------------
const diffOf = (c, p, sameSites = true) => {
  const diff = sameSites && c.v != null && p.v != null ? c.v - p.v : null;
  return { diff, rel: diff != null && p.v !== 0 ? diff / p.v : null };
};
const clean = ({ v, n, sites, partial, notDeduplicated }) => ({ v, n: n ?? null, ...(sites ? { sites, partial, ...(notDeduplicated ? { notDeduplicated } : {}) } : {}) });

export function buildReport(cur, prev, filter = {}) {
  const warnings = [...cur.warnings.map((w) => `[current] ${w}`), ...prev.warnings.map((w) => `[previous] ${w}`)];
  const warn = (w) => { if (!warnings.includes(w)) warnings.push(w); };
  const recs = { current: {}, previous: {} }, wins = { current: cur, previous: prev };
  for (const w of ['current', 'previous']) {
    for (const d of SITES) {
      if (wins[w].datasets.some((x) => x.meta.domain === d)) recs[w][d] = siteRecs(wins[w], d, (m) => warn(`[${w}] ${d}: ${m}`));
      else { recs[w][d] = null; warn(`[${w}] no exports for ${d}: network totals are PARTIAL (not silently summed)`); }
    }
  }
  const sites = {};
  for (const d of SITES) {
    sites[d] = { present: { current: !!recs.current[d], previous: !!recs.previous[d] }, metrics: [] };
    for (const def of DEFS) {
      const c = clean(recs.current[d]?.[def.k] ?? { v: null }), p = clean(recs.previous[d]?.[def.k] ?? { v: null });
      if (recs.current[d] && recs.previous[d] && (c.v == null) !== (p.v == null) && def.g === 'ga4' && def.t !== 'users')
        warn(`Measurement/coverage change: ${d} "${def.l}" is available in ${c.v == null ? 'previous' : 'current'} window only. No change computed; do not describe this as growth or decline.`);
      sites[d].metrics.push({ key: def.k, label: def.l, group: def.g, fmt: def.f, current: c, previous: p, ...diffOf(c, p) });
    }
  }
  const network = DEFS.map((def) => {
    const c = clean(pool(def, recs.current)), p = clean(pool(def, recs.previous));
    const same = c.sites.join() === p.sites.join();
    return { key: def.k, label: def.l, group: def.g, fmt: def.f, current: c, previous: p, ...diffOf(c, p, same), ...(same ? {} : { note: 'contributing sites differ between windows; no change computed' }) };
  });
  const sponsor = {}, channels = {};
  const DIMSETS = [['sponsor'], ['placement'], ['ad_id'], ['sponsor', 'placement', 'ad_id']];
  for (const d of SITES) {
    if (ds(cur, d, 'ga4_sponsor') || ds(prev, d, 'ga4_sponsor')) {
      sponsor[d] = DIMSETS.map((dims) => ({
        dims,
        rows: compareBreakdowns(sponsorBreakdown(cur, d, dims), sponsorBreakdown(prev, d, dims), ['imp', 'via', 'clk', 'house'], [['ctr', 'clk', 'imp', 1]]),
      }));
    }
    const cc = channelBreakdown(cur, d), pc = channelBreakdown(prev, d);
    if (cc || pc) channels[d] = { column: (cc ?? pc).col, rows: compareBreakdowns(cc, pc, ['ses', 'eng', 'clk'], [['engRate', 'eng', 'ses', 1]]) };
  }
  let exact = null;
  if (filter.query || filter.page) {
    const c = exactRow(cur, filter), p = exactRow(prev, filter);
    exact = { query: filter.query ?? null, page: filter.page ?? null, rows: Object.fromEntries([...new Set([...Object.keys(c), ...Object.keys(p)])].map((d) => [d, { current: c[d] ?? null, previous: p[d] ?? null }])) };
  }
  const info = (w) => ({ dir: w.dir, start: w.start, end: w.end, days: w.days, grain: w.grain, timezone: w.timezone });
  return { current: info(cur), previous: info(prev), warnings, network, sites, sponsor, channels, exact };
}
