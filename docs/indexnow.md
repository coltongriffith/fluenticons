# IndexNow change detection (phase 1: offline, dry-run only)

Detects which prerendered pages meaningfully changed between two builds and plans an IndexNow submission. **Phase 1 sends nothing to any real endpoint.** All code uses `node:` built-ins and makes no network requests; tests fail if a non-loopback connection is attempted.

Hosts are an exact allowlist (`scripts/indexnow/common.mjs`): `fluenticons.co`, `materialicons.co`, `lucideicons.co`. Preview hosts such as `*.pages.dev` are rejected everywhere.

## Commands

```sh
# 1. Manifest of a built site (read-only on dist; --out must not be inside a public/ or dist/ tree)
node scripts/indexnow/manifest.mjs --host fluenticons.co --dist dist --revision <sha> --out /tmp/indexnow/curr.json

# 2. Plan (dry run). --prev none, or a missing file, initializes a baseline and plans 0 URLs.
node scripts/indexnow/plan.mjs --host fluenticons.co --prev /tmp/indexnow/prev.json --curr /tmp/indexnow/curr.json \
  --revision <sha> --out /tmp/indexnow/plan.json --state /tmp/indexnow/state --max-changed-fraction 0.2 --canary 10

# 3. Deliver to a LOOPBACK MOCK only (demonstrates state handling)
node scripts/indexnow/send.mjs --plan /tmp/indexnow/plan.json --state /tmp/indexnow/state \
  --endpoint http://127.0.0.1:8787/indexnow --key-file /tmp/indexnow/fake-key.txt

# Tests (Node 22 needs the glob; a bare directory argument is not supported)
node --test "test/indexnow/*.test.mjs"
```

Synthetic example: build tiny sites with `test/indexnow/fixtures.mjs` (`makeSite`, `manifestOf`), edit one page body, and the plan lists exactly that URL as `changed`; rebuilding with only a new `buildId`, a changed sponsor card, or a changed header/footer lists nothing.

## What counts as a change

The digest covers title, first `<h1>`, normalized visible text of `<main>` and its `img src` / `a href` references. Excluded: scripts, styles, `noscript`, comments, sponsor anchors (`rel` contains `sponsored`), elements with `data-hidden-in`, `/_nuxt/` hashed names, `buildId`, and everything outside `<main>` (header, footer).

Queued: added or changed pages that are canonical, on the exact host over HTTPS, trailing-slash pages, not `noindex`, not robots-disallowed (`User-agent: *`, `Disallow` prefix, `*`, `$`), not `_redirects` sources (301/302/303/307/308), not under `/api/`, `/mcp`, `/_nuxt/`, `/search`, `/filter(s)`. Removed pages go to `removals_for_manual_review` and are never queued. Pages with a missing/empty file, no `<main>`, or a non-matching canonical are kept in the manifest with an `excluded` reason.

Fail closed (exit 1, plan written with `submit: []` and an `error`): host not allowlisted or mismatched, mixed or deceptive hosts, malformed JSON, wrong version, duplicate canonicals or sitemap URLs, current manifest with under 50% of the previous usable URLs (partial build), or more than `--max-changed-fraction` of previous URLs changed/added (mass change needs manual review).

Notes: a rollback (current equals an older manifest) shows as changed digests and is planned if within limits. State (`<state>/<host>.json`, keyed `revision|url|digest`) makes reruns plan nothing new: delivered entries and those under manual review are left out, while undelivered ones (`planned`, `rate_limited`, `server_error`) are listed again so a fresh plan can still send them; truncated URLs are not recorded and appear in a later run.

## Delivery state and statuses

200 `accepted`, 202 `received_pending_validation`, 400 `bad_request`, 403 `key_invalid`, 422 `url_or_key_mismatch`, 429 `rate_limited` (honors Retry-After, no immediate retry), 5xx `server_error`, timeout/reset/abort `ambiguous` (never auto-retried; manual review). Entries are marked `sending` before the request, written atomically (temp + rename), guarded by `<state>/<host>.lock` (exclusive create; a stale lock must be removed by hand). `accepted`, `received_pending_validation`, `ambiguous` and `sending` entries are never re-sent. **Receipt is not indexing.** The key is read from `--key-file`; logs show only a fingerprint.

## Deliberately disabled

No live endpoint: `send.mjs` refuses anything but `http://127.0.0.1:<port>` / `http://localhost:<port>` and `--live` ("live IndexNow sending is disabled in this phase"), and refuses when `CI` or `GITHUB_ACTIONS` is set. No real key exists in the repo; nothing is placed in `public/` or any dist.

## Future activation (not done yet)

1. Generate a separate key per host; publish it as a public UTF-8 file at `https://<host>/<key>.txt` containing exactly the key. This is a public ownership token, unrelated to private deploy credentials.
2. Verify the live host serves the expected release, then re-fetch each planned URL and the key file before sending.
3. Use the single endpoint `https://api.indexnow.org/indexnow`, one host per request, canary of at most 10 changed URLs on one host first.
4. Never submit a retrospective full-site batch. Never run from CI, PR, preview, or client code; run it manually after a verified production deploy.
