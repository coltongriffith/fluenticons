import { GROUPS } from './metrics.mjs';
import { SITES } from './load.mjs';

const F = { int: (v) => v.toLocaleString('en-US'), pct: (v) => `${(v * 100).toFixed(2)}%`, pct4: (v) => `${(v * 100).toFixed(4)}%`, dec2: (v) => v.toFixed(2) };
export const fmt = (kind, v) => (v == null ? 'unavailable' : F[kind](v));
const signed = (s, v) => (v > 0 ? `+${s}` : s);
const fmtDiff = (kind, d) => (d == null ? 'unavailable' : (kind.startsWith('pct') ? signed(`${(d * 100).toFixed(kind === 'pct4' ? 4 : 2)} pp`, d) : signed(kind === 'dec2' ? d.toFixed(2) : F.int(d), d)).replace(/^-(0(\.0+)?( pp)?)$/, '$1'));
const fmtRel = (r) => (r == null ? 'unavailable' : signed(`${(r * 100).toFixed(1)}%`, r));
const tag = (m) => (m.sites && m.v != null ? `${m.partial ? ` [partial ${m.sites.length}/${SITES.length}: ${m.sites.join(', ') || 'none'}]` : ''}${m.notDeduplicated && m.v != null ? ' [not deduplicated]' : ''}` : '');
const table = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`), '', ''].join('\n');

function metricTable(rows) {
  return table(['Metric', 'Current', 'Previous', 'Diff', 'Change', 'Sample size (cur / prev)'], rows.map((r) => [
    r.label, fmt(r.fmt, r.current.v) + tag(r.current), fmt(r.fmt, r.previous.v) + tag(r.previous),
    fmtDiff(r.fmt, r.diff), r.note ? `unavailable (${r.note})` : fmtRel(r.rel),
    `${r.current.n == null ? '-' : F.int(r.current.n)} / ${r.previous.n == null ? '-' : F.int(r.previous.n)}`,
  ]));
}
function groups(metrics, depth) {
  let out = '';
  for (const [g, title] of Object.entries(GROUPS)) {
    const rows = metrics.filter((m) => m.group === g);
    if (g !== 'ga4' && rows.every((m) => m.current.v == null && m.previous.v == null)) continue;
    out += `${'#'.repeat(depth)} ${title}${g === 'ga4' ? '' : ' (own denominators; never mixed with GA4)'}\n\n${metricTable(rows)}`;
  }
  return out;
}
const ctext = (c, kind = 'int') => ({ ok: () => fmt(kind, c.v), not_running: () => 'not running', no_export: () => 'no export', unavailable: () => 'unavailable' })[c.s]();
const pair = (x, kind) => `${ctext(x.current, kind)} / ${ctext(x.previous, kind)}`;
const relOf = (x) => (x.current.s === 'ok' && x.previous.s === 'ok' && x.previous.v > 0 ? fmtRel((x.current.v - x.previous.v) / x.previous.v) : 'unavailable');

export function renderMd(rep) {
  const w = (x) => `${x.start} .. ${x.end} (${x.days} day(s), grain ${x.grain}, ${x.timezone})`;
  let o = `# Analytics scorecard\n\n- Current: ${w(rep.current)}\n- Previous: ${w(rep.previous)}\n\n`;
  o += `## Coverage warnings\n\n${rep.warnings.length ? rep.warnings.map((x) => `- ${x}`).join('\n') : '- None'}\n\n`;
  o += `## Network (pooled from site counts; users are NOT deduplicated across sites)\n\n${groups(rep.network, 3)}`;
  for (const d of SITES) {
    const s = rep.sites[d];
    o += `## Site: ${d}\n\n`;
    if (!s.present.current || !s.present.previous) o += `_No exports in ${[!s.present.current && 'current', !s.present.previous && 'previous'].filter(Boolean).join(' and ')} window._\n\n`;
    o += groups(s.metrics, 3);
    for (const sp of rep.sponsor[d] ?? []) {
      o += `### Sponsor breakdown by ${sp.dims.join(' + ')} (cells: current / previous; from the ga4_sponsor export only)\n\n`;
      o += table([...sp.dims, 'Legacy impressions', 'Viewable impressions', 'Clicks', 'House clicks', 'Legacy CTR', 'Click change'],
        sp.rows.map((r) => [...r.dims, pair(r.imp), pair(r.via), pair(r.clk), pair(r.house), pair(r.ctr, 'pct4'), relOf(r.clk)]));
    }
    if (rep.channels[d]) {
      o += `### Channels by ${rep.channels[d].column} (cells: current / previous)\n\n`;
      o += table([rep.channels[d].column, 'Sessions', 'Engaged sessions', 'Engagement rate', 'Sponsor clicks', 'Session change'],
        rep.channels[d].rows.map((r) => [...r.dims, pair(r.ses), pair(r.eng), pair(r.engRate, 'pct'), pair(r.clk), relOf(r.ses)]));
    }
  }
  if (rep.exact) {
    o += `## Search Console exact row (query=${JSON.stringify(rep.exact.query)}, page=${JSON.stringify(rep.exact.page)}) - separate from property totals\n\n`;
    const ex = (r) => (r ? `${F.int(r.clicks)} clicks / ${F.int(r.impressions)} impr / ${fmt('pct', r.ctr)}` : 'unavailable (no matching row)');
    const rows = Object.entries(rep.exact.rows).map(([d, r]) => [d, ex(r.current), ex(r.previous)]);
    o += rows.length ? table(['Site', 'Current', 'Previous'], rows) : '_No export contains a matching row (query+page needs a gsc_queries export with a page column)._\n\n';
  }
  o += `## Limitations\n\n- Useful visits: a session-deduplicated union of copy/code copy/download is reported only when a ga4_useful_sessions export exists. Otherwise use the separate event counts above; they are never summed into a union.\n- Absent events are "unavailable", not zero. A measurement change (newly counted event, new dimension) is never traffic growth.\n- GSC and Bing metrics use their own denominators and are not comparable with GA4 sessions.\n- A sponsor/placement/ad_id present in only one window is "not running" in the other, not 0.\n`;
  return o;
}
