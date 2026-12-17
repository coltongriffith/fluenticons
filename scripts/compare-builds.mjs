// Compares two generated sites (before/after a change) and reports what a
// visitor or a crawler would see differently.
//
//   node scripts/compare-builds.mjs <before dist> <after dist> [--json report.json]
//
// Only build noise that differs on every build is ignored: the build id, hashed
// /_nuxt/ file names and the prerender timestamp. Everything else is compared
// as is, and these are checked field by field on every page and reported by
// name: title, description, robots, canonical, lang, H1, social tags,
// structured data, alternates, links, sponsor links and the visible text.
// Write the report outside the site folders (it isn't part of the site).
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { gzipSync } from "node:zlib";

const [before, after] = process.argv.slice(2, 4);
const jsonOut = process.argv.includes("--json") ? process.argv[process.argv.indexOf("--json") + 1] : "";
if (!before || !after) {
  console.error("usage: node scripts/compare-builds.mjs <before dist> <after dist> [--json report.json]");
  process.exit(2);
}

const files = (root) => {
  const out = new Map();
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      const st = statSync(path);
      if (st.isDirectory()) walk(path);
      else out.set(relative(root, path), st.size);
    }
  };
  walk(root);
  return out;
};

// Build noise only (verified to change between identical builds).
const noise = (s) =>
  s
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "<build-id>")
    .replace(/\/_nuxt\/[\w-]+\.(js|css)/g, "/_nuxt/<hash>.$1")
    .replace(/prerenderedAt["']?:\s*\d+/g, "prerenderedAt:<time>")
    // The prerender time in each page's payload: a bare millisecond timestamp
    // in the serialized array (no page content is a 13-digit number like it).
    .replace(/(?<=[,[])1[789]\d{11}(?=[,\]])/g, "<time>");

const text = (html) =>
  html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const all = (html, re) => [...html.matchAll(re)].map((m) => m[1] ?? m[0]);
const attr = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? "";
const meta = (html, key) => all(html, new RegExp(`<meta[^>]+(?:name|property)="${key}"[^>]*>`, "g")).map((t) => attr(t, "content"));

function fields(html) {
  const head = html.match(/<head[\s\S]*?<\/head>/)?.[0] || "";
  const main = html.match(/<main[\s\S]*<\/main>/)?.[0] || "";
  return {
    title: all(head, /<title>([\s\S]*?)<\/title>/g),
    description: meta(head, "description"),
    robots: meta(head, "robots"),
    canonical: all(head, /<link[^>]+rel="canonical"[^>]*>/g).map((t) => attr(t, "href")),
    alternates: all(head, /<link[^>]+rel="alternate"[^>]*>/g).map((t) => `${attr(t, "hreflang")} ${attr(t, "type")} ${attr(t, "href")}`),
    lang: all(html, /<html[^>]*\slang="([^"]*)"/g),
    h1: all(html, /<h1[^>]*>([\s\S]*?)<\/h1>/g).map(text),
    social: all(head, /<meta[^>]+(?:property|name)="(?:og|twitter):[^"]+"[^>]*>/g).map((t) => noise(t)),
    structuredData: all(html, /<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g),
    links: all(html, /<a\s[^>]*href="([^"]*)"/g),
    sponsors: all(html, /<a\s[^>]*rel="sponsored[^"]*"[^>]*>[\s\S]*?<\/a>/g).map(
      (a) => `${attr(a, "href")} | rel=${attr(a, "rel")} | target=${attr(a, "target")} | hidden-in=${attr(a, "data-hidden-in")} | ${text(a)}`
    ),
    mainText: [text(main)],
  };
}

const read = (root, f) => readFileSync(join(root, f), "utf8");
const A = files(before);
const B = files(after);
const report = { before, after, totals: {}, added: [], removed: [], fields: {}, preloadOnly: [], otherChanged: [], exactFiles: {}, js: {} };
// Script preload hints follow how the JavaScript is split into files; a page
// whose only difference is these lists a different set of hashed chunks.
const withoutPreloads = (s) => s.replace(/<link rel="(?:modulepreload|prefetch|preload)"[^>]*>/g, "");

const count = (m, re) => [...m.keys()].filter((f) => re.test(f)).length;
report.totals = {
  files: [A.size, B.size],
  html: [count(A, /\.html$/), count(B, /\.html$/)],
  bytes: [[...A.values()].reduce((a, b) => a + b, 0), [...B.values()].reduce((a, b) => a + b, 0)],
};
const hashed = (f) => /^_nuxt\//.test(f);
report.added = [...B.keys()].filter((f) => !A.has(f) && !hashed(f));
report.removed = [...A.keys()].filter((f) => !B.has(f) && !hashed(f));

// Files that must match byte for byte.
for (const f of ["sitemap.xml", "robots.txt", "_redirects", "_headers", "ads.txt", "_routes.json", "feed.xml", "llms.txt"]) {
  if (!A.has(f) && !B.has(f)) continue;
  report.exactFiles[f] = A.has(f) && B.has(f) && read(before, f) === read(after, f) ? "same" : "DIFFERENT";
}

for (const f of [...B.keys()].filter((f) => A.has(f) && !hashed(f))) {
  if (f.endsWith(".html")) {
    const [ha, hb] = [read(before, f), read(after, f)];
    if (noise(ha) === noise(hb)) continue;
    const [fa, fb] = [fields(ha), fields(hb)];
    const diff = Object.keys(fa).filter((k) => JSON.stringify(fa[k]) !== JSON.stringify(fb[k]));
    if (!diff.length) (noise(withoutPreloads(ha)) === noise(withoutPreloads(hb)) ? report.preloadOnly : report.otherChanged).push(f);
    for (const k of diff) (report.fields[k] ||= []).push({ file: f, before: fa[k], after: fb[k] });
  } else if (/\.(json|xml|txt|webmanifest|svg)$/.test(f) || f.startsWith("_")) {
    if (noise(read(before, f)) !== noise(read(after, f))) report.otherChanged.push(f);
  } else if (A.get(f) !== B.get(f)) report.otherChanged.push(f);
}

// JavaScript: everything under _nuxt/, and what the homepage loads first.
const js = (root, m) => [...m.keys()].filter((f) => /^_nuxt\/.*\.js$/.test(f));
const gz = (root, list) => list.reduce((n, f) => n + gzipSync(readFileSync(join(root, f))).length, 0);
const entry = (root) => {
  const html = read(root, "index.html");
  return [...new Set(all(html, /(?:src|href)="\/(_nuxt\/[\w-]+\.js)"/g))];
};
report.js = {
  files: [js(before, A).length, js(after, B).length],
  gzipAll: [gz(before, js(before, A)), gz(after, js(after, B))],
  gzipHomeInitial: [gz(before, entry(before)), gz(after, entry(after))],
};

const digest = (root, m) => createHash("sha256").update([...m.keys()].filter((f) => f.endsWith(".html")).sort().join("\n")).digest("hex").slice(0, 12);
report.routeSetDigest = [digest(before, A), digest(after, B)];

const kb = (n) => `${(n / 1024).toFixed(1)} KiB`;
console.log(`files ${report.totals.files.join(" -> ")}, HTML ${report.totals.html.join(" -> ")}, route set ${report.routeSetDigest.join(" -> ")}`);
console.log(`added (excluding hashed _nuxt files): ${report.added.length ? report.added.join(", ") : "none"}`);
console.log(`removed (excluding hashed _nuxt files): ${report.removed.length ? report.removed.join(", ") : "none"}`);
for (const [f, v] of Object.entries(report.exactFiles)) console.log(`${f}: ${v}`);
const fieldNames = Object.keys(report.fields);
console.log(`page fields changed: ${fieldNames.length ? "" : "none"}`);
for (const k of fieldNames) console.log(`  ${k}: ${report.fields[k].length} page(s), e.g. ${report.fields[k][0].file}`);
console.log(`pages whose only change is script preload hints: ${report.preloadOnly.length}`);
console.log(`other changed files (markup or data only, after removing build noise): ${report.otherChanged.length}${report.otherChanged.length ? `, e.g. ${report.otherChanged.slice(0, 5).join(", ")}` : ""}`);
console.log(`JS files ${report.js.files.join(" -> ")}; gzip all ${kb(report.js.gzipAll[0])} -> ${kb(report.js.gzipAll[1])}; homepage initial ${kb(report.js.gzipHomeInitial[0])} -> ${kb(report.js.gzipHomeInitial[1])}`);
if (jsonOut) writeFileSync(jsonOut, JSON.stringify(report, null, 2));
