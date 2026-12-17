import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const tmp = () => mkdtempSync(join(tmpdir(), 'scorecard-'));
export const GA = { 'fluenticons.co': '100000001', 'materialicons.co': '100000002', 'lucideicons.co': '100000003' };

// Write <dir>/<name>.csv and its sidecar. `meta` overrides defaults.
export function put(dir, name, report, csv, meta = {}) {
  mkdirSync(dir, { recursive: true });
  const domain = meta.domain ?? 'fluenticons.co';
  const source = meta.source ?? (report.startsWith('ga4') ? 'ga4' : report.startsWith('gsc') ? 'gsc' : 'bing');
  const m = {
    source, property: source === 'ga4' ? GA[domain] : domain, domain, report, start: '2026-03-08', end: '2026-03-14',
    timezone: 'America/Los_Angeles', grain: 'period', extracted_at: '2026-03-15T00:00:00Z', filters: '', coverage_notes: '', dimension_map: {}, ...meta,
  };
  writeFileSync(join(dir, `${name}.csv`), csv);
  writeFileSync(join(dir, `${name}.csv.meta.json`), JSON.stringify(m));
  return join(dir, `${name}.csv`);
}
export const PREV = { start: '2026-03-01', end: '2026-03-07' };
export const totalsCsv = (a = 100, s = 200, e = 120, p = 600) => `activeUsers,sessions,engagedSessions,screenPageViews\n${a},${s},${e},${p}\n`;

// A minimal valid pair of windows for one site; returns [curDir, prevDir].
export function pair(extra = (cur, prev) => {}) {
  const cur = tmp(), prev = tmp();
  put(cur, 'a', 'ga4_site_totals', totalsCsv());
  put(prev, 'a', 'ga4_site_totals', totalsCsv(), PREV);
  extra(cur, prev);
  return [cur, prev];
}
