# Analytics scorecard (offline)

Compares aggregate exports for fluenticons.co, materialicons.co and lucideicons.co across two windows.
Offline only: no network, no authentication, no dependencies (Node 22, ESM).

```sh
node scripts/scorecard/scorecard.mjs \
  --current test/scorecard/fixtures/current --previous test/scorecard/fixtures/previous \
  --window 7 --query "lucide icons" --page https://lucideicons.co/ [--format md|json] [--out report.md]
node --test "test/scorecard/*.test.mjs"      # tests (Node 22 needs the glob; a bare directory is not accepted)
```

Any validation failure prints `scorecard: error: ...` to stderr and exits non-zero. The fixtures are synthetic, obviously fake numbers.

## Input

Each window is a directory of `*.csv` exports. Every `<file>.csv` needs a sidecar `<file>.csv.meta.json`:

| field | meaning |
|---|---|
| `source` | `ga4`, `gsc` or `bing` (must fit the report type) |
| `property` | GA4: numeric property id. GSC/Bing: the exact domain (`sc-domain:<domain>` / `https://<domain>/` also accepted) |
| `domain` | one of the three domains |
| `report` | report type, below |
| `start`, `end` | `YYYY-MM-DD`, both inclusive (7 days = start..start+6) |
| `timezone` | e.g. `America/Los_Angeles`; must be identical across the comparison |
| `grain` | `day` (needs a `date` column) or `period` (one aggregate per key) |
| `extracted_at`, `filters`, `coverage_notes` | provenance, informational |
| `dimension_map` | GA4 only: maps export column names to logical fields, e.g. `{"customEvent:cd_3": "sponsor"}` |

All files in one directory must share start/end/grain/timezone; one export per domain+report.
Headers are case-sensitive; extra columns are ignored; missing required columns are an error.

| report | required columns | optional |
|---|---|---|
| `ga4_site_totals` | `activeUsers, sessions, engagedSessions, screenPageViews` | `date`, `returningUsers` |
| `ga4_events` | `eventName, eventCount` | `date`, `totalUsers`, `sessions` (unused) |
| `ga4_sponsor` | `eventName, sponsor, placement, ad_id, eventCount` (dimensions may arrive as `customEvent:*`, resolved through `dimension_map`) | `date`, `totalUsers` |
| `ga4_channels` | `sessionDefaultChannelGroup` or `sessionSourceMedium`, `sessions, engagedSessions` | `date`, `sponsorClicks` |
| `ga4_useful_sessions` | `sessions, definition` (one definition per export; session-deduplicated union) | `date` |
| `gsc_pages` | `page, clicks, impressions` | `date`, `ctr`, `position`, `query` |
| `gsc_queries` | `query, clicks, impressions` | `date`, `ctr`, `position`, `page` |
| `bing_pages` | `page, clicks, impressions` | `date` |

Units: counts are non-negative integers (`12,345` and quoted values are fine; blank = unavailable, never 0).
`ctr` may be `7.38%` or `0.0738`: a column is percent if any cell has `%` or any value is above 1. CTR is always
recomputed from pooled clicks/impressions. `position` is a per-row average and is never summed; totals use the impression-weighted mean.
GSC/Bing page URLs must be on the exact domain (`www.` is rejected). A `gsc_queries`/`gsc_pages` file with both `query` and `page`
is "detail": used only by `--query/--page`, never as property totals (avoids double counting).

## Rules enforced

Rejected: unknown or mismatched domain/property/URLs, duplicate keys (date + dimensions), negatives, non-integer counts,
start > end, daily rows outside the range, overlapping or unequal-length windows, mixed grains or timezones, previous window later than current,
GA4 property changing between windows, unmapped `customEvent:*` columns, two exports for the same domain+report.
`--window 7|28` additionally requires both windows to be exactly that long with no daily coverage gaps.

Not rejected, reported under *Coverage warnings*: missing days in daily exports (listed, never zero-padded or extrapolated);
a site with no exports (network marked `partial k/3`, listing contributing sites; network change is computed only when the same sites contribute in both windows);
a metric available in one window only (flagged as a measurement/coverage change, no change computed).

## Output semantics

- Per metric: current, previous, absolute diff (percentage points for rates), relative change (unavailable when previous is 0/missing), sample size (counts: the count; ratios: the denominator).
- Absent data is **unavailable**, not 0: an event name missing from `ga4_events` (e.g. `sponsor_viewable_impression`) is unavailable; an explicit `0` row is 0.
  Combined copies = `copy_icon + copy_code` and needs both. `sister_site_click` and `twin_click` stay separate.
- Users: only period-grain user values are used. Daily user rows are never summed into period users (unavailable + warning). Network users are a sum across properties and are labelled `[not deduplicated]`.
- Ratios (engagement rate, legacy CTR = `sponsor_click / sponsor_impression`, clicks per 1,000 sessions, GSC CTR) are pooled from counts, never the mean of site percentages. Zero denominator = unavailable.
- Sponsor breakdowns (by sponsor, placement, ad_id and the exact triple) come only from the `ga4_sponsor` export; nothing is joined from other tables.
  Empty, `(not set)` and `unknown` values go to a visible `unknown/(not set)` bucket; `house` is its own row; both sort last.
  A key present in one window only is **"not running"** in the other (not 0, no change computed). `no export` means that window has no `ga4_sponsor` file.
  Within a breakdown, an event type that appears elsewhere in the export but not for a key counts as 0 for that key (GA4 omits zero rows); an event type absent from the whole export is unavailable.
- GSC and Bing have their own tables and denominators; they are never mixed with GA4 sessions.
- Useful visits (sessions with a successful copy, code copy or download) are reported only from a `ga4_useful_sessions` export. Otherwise the separate event counts are shown and a limitation is printed; no union is reconstructed from sums.

## Limitations

- Aggregates only: no deduplication across sites or days is possible, so users and "useful visits" cannot be derived.
- Event counts count events, not sessions or people. GSC page/query exports are subject to Google's anonymized-query filtering, so query totals need not equal page totals.
- Reading windows is the user's responsibility: the tool checks declared ranges and daily coverage, not that an export used the same filters.

## Measurement changes are not traffic growth

A newly counted event, renamed event, new custom dimension, changed filter or changed property is a measurement change.
It must never be described as growth or decline in traffic or engagement. The scorecard shows such metrics as unavailable for the window
that lacks them and prints a warning instead of a change figure. Compare only like-for-like definitions.
