// Sponsor dates and links (app/utils/sponsor.ts) with synthetic advertisers.
// The real bookings in app/sponsor.ts are only read, never changed: the last
// test pins their links so an edit shows up here.
// Run: yarn test (node --test 'test/**/*.test.mjs'); Node 22.18+ strips the types.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isLive, sponsorLink, sponsorList, sponsorSlug } from "../app/utils/sponsor.ts";

const DAY = 86_400_000;
const base = {
  active: true,
  name: "Acme Widgets",
  tagline: "Synthetic test sponsor",
  url: "https://example.com/landing",
  logo: "/sponsors/acme.svg",
  logoAlt: "Acme logo",
  startDate: "2030-03-10",
  endDate: "2030-03-12",
};
const at = (iso) => Date.parse(iso);

test("dates are whole UTC days, start and end inclusive", () => {
  const start = at("2030-03-10T00:00:00Z");
  const after = at("2030-03-13T00:00:00Z");
  assert.equal(isLive(base, start - 1), false, "1 ms before the first day");
  assert.equal(isLive(base, start), true, "first millisecond of the first day");
  assert.equal(isLive(base, after - 1), true, "last millisecond of the last day");
  assert.equal(isLive(base, after), false, "first millisecond after the last day");
  assert.equal(after - start, 3 * DAY);
});

test("inactive, expired, future and missing sponsors never show", () => {
  const now = at("2030-03-11T12:00:00Z");
  assert.equal(isLive({ ...base, active: false }, now), false, "inactive");
  assert.equal(isLive({ ...base, startDate: "2030-01-01", endDate: "2030-01-31" }, now), false, "expired");
  assert.equal(isLive({ ...base, startDate: "2030-06-01", endDate: "2030-06-30" }, now), false, "future");
  assert.equal(isLive(null, now), false);
  assert.equal(isLive(undefined, now), false);
});

test("zero to three running sponsors", () => {
  const now = at("2030-03-11T12:00:00Z");
  const b = { ...base, name: "Globex" };
  const c = { ...base, name: "Initech" };
  const off = { ...base, name: "Umbrella", active: false };
  const running = (list) => sponsorList(list).filter((s) => isLive(s, now)).map((s) => sponsorSlug(s.name));
  assert.deepEqual(running([off]), []);
  assert.deepEqual(running(base), ["acme-widgets"], "a single object is a list of one");
  assert.deepEqual(running([base, b]), ["acme-widgets", "globex"]);
  assert.deepEqual(running([base, b, c, off]), ["acme-widgets", "globex", "initech"]);
});

test("an untagged link gets this site's source and the placement", () => {
  assert.equal(
    sponsorLink(base, "icon", "materialicons"),
    "https://example.com/landing?utm_source=materialicons&utm_medium=sponsor&utm_campaign=acme-widgets&utm_content=icon"
  );
  const withQuery = { ...base, url: "https://example.com/p?ref=1#pricing" };
  assert.equal(
    sponsorLink(withQuery, "guide", "lucideicons"),
    "https://example.com/p?ref=1&utm_source=lucideicons&utm_medium=sponsor&utm_campaign=acme-widgets&utm_content=guide#pricing",
    "existing query and fragment are kept"
  );
});

test("a link the sponsor tagged is used exactly as given", () => {
  const url = "https://example.com/?utm_source=partner&utm_medium=paid&utm_campaign=x&ref=A%20B#top";
  for (const placement of ["homepage", "icon", "editor", "guide", "copy_toast", "sponsor_page"]) {
    assert.equal(sponsorLink({ ...base, url }, placement, "fluenticons"), url);
  }
});

test("the live bookings' links are unchanged on every site and placement", async () => {
  const sites = {
    fluenticons: (await import("../app/sponsor.ts")).default,
    materialicons: (await import("../sites/material/app/sponsor.ts")).default,
    lucideicons: (await import("../sites/lucide/app/sponsor.ts")).default,
  };
  for (const [source, list] of Object.entries(sites)) {
    for (const s of sponsorList(list)) {
      const tagged = /[?&]utm_/.test(s.url);
      for (const placement of ["homepage", "icon", "editor", "guide", "copy_toast", "sponsor_page"]) {
        const href = sponsorLink(s, placement, source);
        if (tagged) assert.equal(href, s.url, `${source} ${s.name}: tagged link kept as is`);
        else {
          const u = new URL(href);
          assert.equal(u.searchParams.get("utm_source"), source);
          assert.equal(u.searchParams.get("utm_content"), placement);
          assert.equal(u.searchParams.getAll("utm_source").length, 1, "no duplicate parameters");
        }
      }
    }
  }
});
