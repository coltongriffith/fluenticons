import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { parseCsv } from '../../scripts/scorecard/csv.mjs';
import { loadWindow, loadDataset, checkComparison, parseNum, parseCtrColumn, daysBetween } from '../../scripts/scorecard/load.mjs';
import { ratio, buildReport } from '../../scripts/scorecard/metrics.mjs';
import { renderMd, fmt } from '../../scripts/scorecard/render.mjs';
import { run } from '../../scripts/scorecard/scorecard.mjs';
import { tmp, put, pair, PREV, totalsCsv } from './helpers.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = join(HERE, '../../scripts/scorecard/scorecard.mjs');
const FIX = join(HERE, 'fixtures');
const report = (cur, prev, f) => buildReport(loadWindow(cur), loadWindow(prev), f);
const row = (rep, key, site) => (site ? rep.sites[site].metrics : rep.network).find((m) => m.key === key);

// ---- arithmetic ----------------------------------------------------------------
test('reconciliation arithmetic: legacy CTR and clicks per 1,000 sessions', () => {
  assert.equal((ratio(120, 48000) * 100).toFixed(4), '0.2500');
  assert.equal(fmt('pct4', ratio(120, 48000)), '0.2500%');
  assert.equal(ratio(120, 16000, 1000).toFixed(2), '7.50');
});
test('zero denominator is unavailable, not 0 or Infinity', () => {
  assert.equal(ratio(5, 0), null);
  assert.equal(ratio(null, 10), null);
  assert.equal(fmt('pct', null), 'unavailable');
  const [c, p] = pair((cur) => put(cur, 'e', 'ga4_events', 'eventName,eventCount\nsponsor_impression,0\nsponsor_click,5\n'));
  const m = row(report(c, p), 'legacyCtr', 'fluenticons.co');
  assert.equal(m.current.v, null);
  assert.equal(m.rel, null);
});

// ---- CSV / numbers -------------------------------------------------------------
test('csv: BOM, quoted commas/quotes/newlines, CRLF', () => {
  const rows = parseCsv('\uFEFFa,b\r\n"x, y","say ""hi"""\r\n"line1\nline2",3\r\n');
  assert.deepEqual(rows, [['a', 'b'], ['x, y', 'say "hi"'], ['line1\nline2', '3']]);
});
test('numbers: thousands separators, quoted, empty is unavailable not zero', () => {
  assert.equal(parseNum('"12,345"'.replace(/"/g, ''), 'x'), 12345);
  assert.equal(parseNum('', 'x'), null);
  const [c, p] = pair((cur) => put(cur, 'a', 'ga4_site_totals', 'activeUsers,sessions,engagedSessions,screenPageViews\n"1,000","12,345",,"3,000"\n'));
  const rep = report(c, p);
  assert.equal(row(rep, 'sessions', 'fluenticons.co').current.v, 12345);
  assert.equal(row(rep, 'engagedSessions', 'fluenticons.co').current.v, null);
  assert.equal(row(rep, 'engagementRate', 'fluenticons.co').current.v, null);
});
test('ctr: percent and decimal are normalized', () => {
  assert.deepEqual(parseCtrColumn(['7.38%', '1.00%']), [0.0738, 0.01]);
  assert.deepEqual(parseCtrColumn(['0.0738', '0.5', '']), [0.0738, 0.5, null]);
  assert.deepEqual(parseCtrColumn(['7.38', '12']), [0.0738, 0.12]);
  assert.throws(() => parseCtrColumn(['150%']), /above 100%/);
});
test('GSC CTR is recomputed from pooled clicks/impressions; positions are not summed', () => {
  const [c, p] = pair((cur, prev) => {
    put(cur, 'g', 'gsc_pages', 'page,clicks,impressions,ctr,position\nhttps://fluenticons.co/,10,100,10%,2\nhttps://fluenticons.co/x,10,900,1%,10\n');
  });
  const rep = report(c, p);
  assert.equal(row(rep, 'gscP_ctr', 'fluenticons.co').current.v, 0.02); // not mean(10%,1%)
  assert.equal(row(rep, 'gscP_pos', 'fluenticons.co').current.v, 9.2); // impression-weighted, not summed
});

// ---- validation ----------------------------------------------------------------
const bad = (csv, meta, re, report_ = 'ga4_events') => {
  const d = tmp();
  const f = put(d, 'x', report_, csv, meta);
  assert.throws(() => loadDataset(f), re);
};
test('rejects duplicate keys, negatives, non-integers, missing columns', () => {
  bad('eventName,eventCount\nsearch,1\nsearch,2\n', {}, /duplicate key/);
  bad('eventName,eventCount\nsearch,-1\n', {}, /negative/);
  bad('eventName,eventCount\nsearch,1.5\n', {}, /non-integer/);
  bad('eventName\nsearch\n', {}, /missing required column\(s\): eventCount/);
});
test('rejects start > end, unknown domain, mismatched domain/property/URLs', () => {
  bad('eventName,eventCount\nsearch,1\n', { start: '2026-03-14', end: '2026-03-08' }, /after end/);
  bad('eventName,eventCount\nsearch,1\n', { domain: 'example.com' }, /not one of/);
  bad('page,clicks,impressions\nhttps://materialicons.co/,1,2\n', {}, /not on exact domain fluenticons.co/, 'gsc_pages');
  bad('page,clicks,impressions\nhttps://www.fluenticons.co/,1,2\n', {}, /not on exact domain/, 'gsc_pages');
  bad('page,clicks,impressions\nhttps://fluenticons.co/,1,2\n', { property: 'materialicons.co' }, /does not match domain/, 'gsc_pages');
  bad('eventName,eventCount\nsearch,1\n', { property: 'fluenticons.co' }, /numeric id/);
});
test('date boundaries: end is inclusive; rows past end are rejected', () => {
  assert.equal(daysBetween('2026-03-08', '2026-03-14'), 7);
  const csv = (d) => `date,eventName,eventCount\n${d},search,1\n`;
  const ok = put(tmp(), 'x', 'ga4_events', csv('2026-03-14'), { grain: 'day' });
  assert.equal(loadDataset(ok).rows.length, 1);
  bad(csv('2026-03-15'), { grain: 'day' }, /outside declared range/);
  bad(csv('2026-03-07'), { grain: 'day' }, /outside declared range/);
  assert.equal(loadDataset(put(tmp(), 'x', 'ga4_events', csv('20260314'), { grain: 'day' })).rows[0].date, '2026-03-14'); // GA4 YYYYMMDD
});
test('daily export: missing days are reported as gaps, never padded', () => {
  const d = tmp();
  put(d, 'x', 'ga4_site_totals', 'date,activeUsers,sessions,engagedSessions,screenPageViews\n2026-03-08,1,10,5,30\n2026-03-09,1,10,5,30\n2026-03-12,1,10,5,30\n', { grain: 'day' });
  const w = loadWindow(d);
  assert.deepEqual(w.gaps[0].missing, ['2026-03-10', '2026-03-11', '2026-03-13', '2026-03-14']);
  assert.match(w.warnings[0], /4 day\(s\): 2026-03-10\.\.2026-03-11, 2026-03-13\.\.2026-03-14/);
  const p = tmp();
  put(p, 'x', 'ga4_site_totals', 'date,activeUsers,sessions,engagedSessions,screenPageViews\n2026-03-01,1,10,5,30\n', { grain: 'day', ...PREV });
  const rep = buildReport(w, loadWindow(p));
  assert.equal(row(rep, 'sessions', 'fluenticons.co').current.v, 30); // 3 observed days summed; no zero fill / extrapolation
  assert.match(rep.warnings.join('\n'), /Coverage gap/);
});
test('comparison: overlapping, unequal length, mixed grain are rejected', () => {
  const mk = (meta) => { const d = tmp(); put(d, 'a', 'ga4_site_totals', totalsCsv(), meta); return loadWindow(d); };
  const cur = mk({});
  assert.throws(() => checkComparison(cur, mk({ start: '2026-03-14', end: '2026-03-20' })), /overlap/);
  assert.throws(() => checkComparison(cur, mk({ start: '2026-03-01', end: '2026-03-08' })), /overlap/);
  assert.throws(() => checkComparison(cur, mk({ start: '2026-02-20', end: '2026-02-25' })), /unequal length/);
  const daily = tmp();
  put(daily, 'a', 'ga4_site_totals', 'date,activeUsers,sessions,engagedSessions,screenPageViews\n2026-03-01,1,1,1,1\n', { grain: 'day', ...PREV });
  assert.throws(() => checkComparison(cur, loadWindow(daily)), /mixed grains/);
  const mixed = tmp();
  put(mixed, 'a', 'ga4_site_totals', totalsCsv());
  put(mixed, 'b', 'ga4_events', 'date,eventName,eventCount\n2026-03-08,search,1\n', { grain: 'day' });
  assert.throws(() => loadWindow(mixed), /mixed grains/);
});
test('--window checks length and fullness', () => {
  const [c, p] = pair();
  assert.doesNotThrow(() => checkComparison(loadWindow(c), loadWindow(p), 7));
  assert.throws(() => checkComparison(loadWindow(c), loadWindow(p), 28), /--window 28/);
});

// ---- network / coverage ----------------------------------------------------------
test('incomplete property: network is marked partial and not silently summed', () => {
  const [c, p] = pair((cur, prev) => {
    put(cur, 'b', 'ga4_site_totals', totalsCsv(50, 100, 60, 300), { domain: 'lucideicons.co' });
    put(prev, 'b', 'ga4_site_totals', totalsCsv(50, 100, 60, 300), { domain: 'lucideicons.co', ...PREV });
  });
  const rep = report(c, p);
  const m = row(rep, 'sessions');
  assert.equal(m.current.v, 300);
  assert.equal(m.current.partial, true);
  assert.deepEqual(m.current.sites, ['fluenticons.co', 'lucideicons.co']);
  assert.match(rep.warnings.join('\n'), /no exports for materialicons.co: network totals are PARTIAL/);
  assert.match(renderMd(rep), /\[partial 2\/3: fluenticons.co, lucideicons.co\]/);
});
test('network ratios are pooled, not the mean of site percentages', () => {
  const [c, p] = pair((cur, prev) => {
    put(cur, 'b', 'ga4_site_totals', totalsCsv(1, 800, 400, 1), { domain: 'lucideicons.co' }); // site a: 120/200=60%, b: 50%
    put(prev, 'b', 'ga4_site_totals', totalsCsv(1, 800, 400, 1), { domain: 'lucideicons.co', ...PREV });
  });
  assert.equal(row(report(c, p), 'engagementRate').current.v, 0.52); // (120+400)/(200+800)
});
test('users are never summed across days; network users labelled not deduplicated', () => {
  const d = tmp(), q = tmp();
  put(d, 'a', 'ga4_site_totals', 'date,activeUsers,sessions,engagedSessions,screenPageViews\n2026-03-08,5,10,5,30\n2026-03-09,5,10,5,30\n', { grain: 'day' });
  put(q, 'a', 'ga4_site_totals', 'date,activeUsers,sessions,engagedSessions,screenPageViews\n2026-03-01,5,10,5,30\n', { grain: 'day', ...PREV });
  const rep = buildReport(loadWindow(d), loadWindow(q));
  assert.equal(row(rep, 'activeUsers', 'fluenticons.co').current.v, null);
  assert.match(rep.warnings.join('\n'), /never summed across days/);
  const [c, p] = pair((cur, prev) => {
    put(cur, 'b', 'ga4_site_totals', totalsCsv(), { domain: 'lucideicons.co' });
    put(prev, 'b', 'ga4_site_totals', totalsCsv(), { domain: 'lucideicons.co', ...PREV });
  });
  const u = row(report(c, p), 'activeUsers');
  assert.equal(u.current.v, 200);
  assert.equal(u.current.notDeduplicated, true);
  assert.match(renderMd(report(c, p)), /Active users \| 200 \[partial 2\/3.*\[not deduplicated\]/);
});

// ---- events, sponsors ------------------------------------------------------------
test('missing event rows are unavailable (not 0); explicit 0 stays 0; copies need both parts', () => {
  const [c, p] = pair((cur) => put(cur, 'e', 'ga4_events', 'eventName,eventCount\nsearch,0\ncopy_icon,7\n'));
  const rep = report(c, p);
  assert.equal(row(rep, 'search', 'fluenticons.co').current.v, 0);
  assert.equal(row(rep, 'copy_icon', 'fluenticons.co').current.v, 7);
  assert.equal(row(rep, 'copy_code', 'fluenticons.co').current.v, null);
  assert.equal(row(rep, 'copies', 'fluenticons.co').current.v, null);
  assert.equal(row(rep, 'search', 'fluenticons.co').rel, null); // previous has no events export
});
test('viewable impressions absent -> unavailable; newly counted event is flagged, not growth', () => {
  const [c, p] = pair((cur, prev) => {
    put(cur, 'e', 'ga4_events', 'eventName,eventCount\nsponsor_impression,100\nsponsor_viewable_impression,60\n');
    put(prev, 'e', 'ga4_events', 'eventName,eventCount\nsponsor_impression,90\n', PREV);
  });
  const rep = report(c, p);
  const v = row(rep, 'sponsor_viewable_impression', 'fluenticons.co');
  assert.equal(v.previous.v, null);
  assert.equal(v.diff, null);
  assert.equal(v.rel, null);
  assert.match(rep.warnings.join('\n'), /Measurement\/coverage change.*Sponsor viewable.*do not describe this as growth/);
});
const SP = (a, b, c) => `eventName,${a},${b},${c},eventCount\nsponsor_impression,acme,header,ad1,1000\nsponsor_click,acme,header,ad1,10\nsponsor_impression,,footer,(not set),50\nsponsor_click,Globex,header,ad2,5\nsponsor_impression,Globex,header,ad2,500\n`;
test('ga4_sponsor: dimension_map resolves differing custom-dimension slots per property; unmapped slot rejected', () => {
  const [c, p] = pair((cur, prev) => {
    put(cur, 's1', 'ga4_sponsor', SP('customEvent:cd_1', 'customEvent:cd_2', 'customEvent:cd_3'),
      { dimension_map: { 'customEvent:cd_1': 'sponsor', 'customEvent:cd_2': 'placement', 'customEvent:cd_3': 'ad_id' } });
    put(cur, 's2', 'ga4_sponsor', SP('customEvent:cd_2', 'customEvent:cd_1', 'customEvent:cd_3'), // same slots, different meaning
      { domain: 'lucideicons.co', dimension_map: { 'customEvent:cd_2': 'sponsor', 'customEvent:cd_1': 'placement', 'customEvent:cd_3': 'ad_id' } });
    put(cur, 't2', 'ga4_site_totals', totalsCsv(), { domain: 'lucideicons.co' });
  });
  const rep = report(c, p);
  for (const site of ['fluenticons.co', 'lucideicons.co']) {
    const bySponsor = rep.sponsor[site].find((x) => x.dims.join() === 'sponsor').rows;
    assert.deepEqual(bySponsor.map((r) => r.dims[0]), ['acme', 'Globex', 'unknown/(not set)']); // (not set)/empty kept, last
    assert.equal(bySponsor.find((r) => r.dims[0] === 'acme').clk.current.v, 10);
  }
  const d = tmp();
  const f = put(d, 'u', 'ga4_sponsor', SP('customEvent:cd_1', 'customEvent:cd_2', 'customEvent:cd_9'), { dimension_map: { 'customEvent:cd_1': 'sponsor', 'customEvent:cd_2': 'placement' } });
  assert.throws(() => loadDataset(f), /unmapped custom dimension column\(s\): customEvent:cd_9/);
});
test('changing sponsor lineup: absent sponsor is "not running" (not 0); no export is distinct', () => {
  const plain = (rows) => `eventName,sponsor,placement,ad_id,eventCount\n${rows}`;
  const [c, p] = pair((cur, prev) => {
    put(cur, 's', 'ga4_sponsor', plain('sponsor_impression,acme,header,a1,100\nsponsor_click,acme,header,a1,4\nsponsor_impression,newco,header,n1,50\n'));
    put(prev, 's', 'ga4_sponsor', plain('sponsor_impression,acme,header,a1,80\nsponsor_click,acme,header,a1,2\nsponsor_impression,oldco,header,o1,70\n'), PREV);
  });
  const rows = report(c, p).sponsor['fluenticons.co'][0].rows;
  const get = (n) => rows.find((r) => r.dims[0] === n);
  assert.deepEqual(get('newco').imp, { current: { s: 'ok', v: 50 }, previous: { s: 'not_running' } });
  assert.deepEqual(get('oldco').imp, { current: { s: 'not_running' }, previous: { s: 'ok', v: 70 } });
  assert.equal(get('newco').clk.current.v, 0); // clicks observed elsewhere in the export -> 0 for a running sponsor
  assert.equal(get('acme').via.current.s, 'unavailable'); // viewable never exported -> unavailable
  const md = renderMd(report(c, p));
  assert.match(md, /newco \| 50 \/ not running/);
  assert.equal(report(c, p).sponsor['lucideicons.co'], undefined);
});
test('useful visits stay unavailable without a deduplicated export; limitation printed', () => {
  const [c, p] = pair((cur) => put(cur, 'e', 'ga4_events', 'eventName,eventCount\ncopy_icon,5\ncopy_code,5\ndownload_icon,5\n'));
  const rep = report(c, p);
  assert.equal(row(rep, 'useful_visits', 'fluenticons.co').current.v, null);
  assert.match(renderMd(rep), /never summed into a union/);
  const [c2, p2] = pair((cur, prev) => {
    put(cur, 'u', 'ga4_useful_sessions', 'sessions,definition\n40,copy_or_download\n');
    put(prev, 'u', 'ga4_useful_sessions', 'sessions,definition\n30,copy_or_download\n', PREV);
  });
  assert.equal(row(report(c2, p2), 'useful_visits', 'fluenticons.co').current.v, 40);
});
test('exact query+page filter is reported apart from property totals', () => {
  const q = 'query,page,clicks,impressions\n"lucide icons",https://lucideicons.co/,30,300\nother,https://lucideicons.co/x,5,50\n';
  const [c, p] = pair((cur, prev) => {
    put(cur, 'q', 'gsc_queries', q, { domain: 'lucideicons.co' });
    put(prev, 'q', 'gsc_queries', q.replace('30,300', '20,400'), { domain: 'lucideicons.co', ...PREV });
  });
  const rep = report(c, p, { query: 'lucide icons', page: 'https://lucideicons.co/' });
  assert.equal(rep.exact.rows['lucideicons.co'].current.clicks, 30);
  assert.equal(rep.exact.rows['lucideicons.co'].previous.ctr, 0.05);
  assert.equal(row(rep, 'gscQ_clicks', 'lucideicons.co').current.v, null); // detail export is not property totals
  assert.match(renderMd(rep), /30 clicks \/ 300 impr \/ 10.00%/);
});

// ---- end to end ------------------------------------------------------------------
test('end-to-end fixtures render markdown with every section', () => {
  const md = run(['--current', join(FIX, 'current'), '--previous', join(FIX, 'previous'), '--window', '7', '--query', 'lucide icons', '--page', 'https://lucideicons.co/']);
  for (const s of ['# Analytics scorecard', '## Coverage warnings', '## Network', '## Site: fluenticons.co', '## Site: materialicons.co', '## Site: lucideicons.co', 'Sponsor breakdown by sponsor + placement + ad_id', '## Search Console exact row', '## Limitations'])
    assert.ok(md.includes(s), s);
  assert.match(md, /Sponsor viewable impressions \(strict\) \| unavailable \| unavailable \|/); // materialicons: no sponsor events
  assert.match(md, /globex \| 10,000 \/ not running/);
  assert.match(md, /Sponsor impressions \(legacy\) \| 50,000 \[partial 2\/3/);
  const json = JSON.parse(run(['--current', join(FIX, 'current'), '--previous', join(FIX, 'previous'), '--format', 'json']));
  assert.equal(json.network.find((m) => m.key === 'sessions').current.v, 35000);
});
test('CLI: non-zero exit and clear message on invalid input; zero on success', () => {
  const run_ = (args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
  const ok = run_(['--current', join(FIX, 'current'), '--previous', join(FIX, 'previous')]);
  assert.equal(ok.status, 0);
  const same = run_(['--current', join(FIX, 'current'), '--previous', join(FIX, 'current')]);
  assert.notEqual(same.status, 0);
  assert.match(same.stderr, /scorecard: error: periods overlap/);
  assert.notEqual(run_([]).status, 0);
});
