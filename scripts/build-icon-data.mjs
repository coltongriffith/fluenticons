// Builds everything the site renders from data/icons.json, data/meta.json,
// public/icons/*.svg and content/guides/*.md. Run automatically by
// `yarn dev` / `yarn generate`.
//
// `node scripts/build-icon-data.mjs` builds fluenticons.co (the repo root);
// `node scripts/build-icon-data.mjs sites/material` builds another site from
// its own data, icons and guides, with the settings in its build.config.mjs.
//
// app/generated/
//   index.json        client search index: [slug, name, styles, keywords (comma-separated), filledFile?, regularFile?, previewFile?][]
//                     styles: 1 = filled, 2 = regular, 3 = both; file names only when non-standard;
//                     previewFile only for designs with neither (a Color or Light file)
//   details.json      build-time only: { [slug]: { description, legacy, related, variants,
//                     filled?, regular?, color?, light? } } where each style = { file, size, body? }
//   color.json        [slug, name, file][] for designs with a Color style
//   tags.json         { [tag]: { name, slugs } } for keywords shared by enough icons
//   stats.json        counts used in page copy, and the @fluentui/svg-icons version
//   new.json          [{ date, icons: [slug, name, file][] }] newest first, for /new/
//   public/feed.xml   RSS feed of those updates
//   ui-icons.json     inner SVG markup for the site's own UI icons
//   api-catalog.json  fluenticons.co only: the agent API's catalogue (see agent/catalog.js)
//   guides.json       [{ slug, path, title, description, date, html }]
//   flags.json        { [flag]: boolean }: additions that are off until reviewed (see FLAGS)
//   categories.json   sites with categoryPages: { [slug]: { name, slugs } } from each icon's category
//   category-names.json  { [slug]: name } of those
//   mui.json          sites whose icons have MUI names: [slug, name, mui][]
//   public/og/*.png   sites with ogImages: social preview images for the most used icons
//                     (as many as the Cloudflare Pages file limit leaves room for)
//   public/_redirects sites with categoryPages: 301s for guides with their own path and
//                     topic pages replaced by category pages
//   routes.json       every prerendered page path
//   public/sitemap.xml
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from "node:fs";
import { marked } from "marked";
import { execFileSync } from "node:child_process";
import { renameSync, rmSync } from "node:fs";
import { matchSites } from "./cross-links.mjs";
import { usageText } from "./icon-copy.mjs";
import { svgParts } from "../app/utils/svgBody.mjs";

// Settings for fluenticons.co; other sites export the same shape.
const FLUENT = {
  root: new URL("../", import.meta.url),
  url: "https://fluenticons.co",
  defaultFile: (slug, style) => `ic_fluent_${slug}_24_${style}.svg`,
  // Grid pages besides the homepage, and other data pages.
  extraRoutes: ["/outlined", "/color", "/ai", "/sponsor", "/segoe-fluent-icons", "/segoe-mdl2-assets"],
  // Writes app/generated/segoe.json for /segoe-fluent-icons/ from data/segoe-fluent-icons.json,
  // and app/generated/segoe-mdl2.json for /segoe-mdl2-assets/ from data/segoe-mdl2-assets.json.
  segoe: true,
  // Homepage link blocks (home.json). Fluent has no usage data, so "Common
  // icons" is a fixed list of everyday interface icons; sites with popularity
  // data show their most used icons instead.
  homeCommon: "home search settings person add delete edit mail calendar chat share arrow_left arrow_right chevron_down checkmark dismiss star heart alert document folder cart lock_closed globe".split(" "),
  homeTopics: "edit arrow file text chart document image video camera audio person contact message email device mobile web cloud security settings time travel money ai".split(" "),
  // Writes app/generated/api-catalog.json for the agent API (agent/, functions/).
  apiCatalog: true,
  dataPage: /^\/(?:$|outlined|color|browse|tag|icon\/)/,
  tagMin: 10,
  // Which icon set this is ("fluent" | "material" | "lucide"), and the sister
  // sites whose matching icons icon pages link to ("Also in …").
  kind: "fluent",
  // Additions that stay off until reviewed (see FLAGS below).
  flags: { guideIconLinks: true, guideAnswers: false, viewableImpressions: false, uiSurfaceParam: true },
  crossSites: [
    { key: "material", kind: "material", data: "sites/material/data/icons.json" },
    { key: "lucide", kind: "lucide", data: "sites/lucide/data/icons.json" },
  ],
  uiIcons: Object.fromEntries(
    [
      "search_24_filled",
      "position_backward_24_filled",
      "weather_sunny_24_regular",
      "weather_moon_24_regular",
      "heart_24_regular",
      "heart_24_filled",
      "copy_24_regular",
      "arrow_download_24_regular",
      "folder_24_regular",
      "chevron_down_24_regular",
      "balloon_24_regular",
      "sticker_24_regular",
      "dismiss_24_regular",
      "open_24_regular",
      "checkmark_24_regular",
      "megaphone_loud_24_regular",
    ].map((key) => [key, `ic_fluent_${key}.svg`])
  ),
  feed: {
    title: "New Fluent icons | Fluenticons",
    item: (n) => `${n} new Fluent icon${n === 1 ? "" : "s"}`,
    description: "New icons in Microsoft's Fluent UI System Icons, as they're added to Fluenticons.",
  },
};
const config = process.argv[2]
  ? (await import(new URL(`../${process.argv[2].replace(/\/$/, "")}/build.config.mjs`, import.meta.url))).default
  : FLUENT;

const root = config.root;
const read = (path) => readFileSync(new URL(path, root), "utf8");
const outDir = new URL("app/generated/", root);
mkdirSync(new URL("public/", outDir), { recursive: true });
const write = (name, data) =>
  writeFileSync(new URL(name, outDir), typeof data === "string" ? data : JSON.stringify(data));

const SITE = config.url;

// ---- Preview flags ---------------------------------------------------------
// Additions that are off on the live sites until they've been reviewed. Each
// site turns one on in its build settings (`flags` above, or its
// build.config.mjs); set it back to false to undo it. For a preview build,
// PREVIEW_FLAGS=all (or a comma-separated list) turns them on without
// changing any file:  PREVIEW_FLAGS=all yarn lucide:generate
//   guideIconLinks       guides: "Icons used in this example" rows and the
//                        other links marked <!-- flag:guideIconLinks -->
//   guideAnswers         guides: sections marked <!-- flag:guideAnswers -->
//   viewableImpressions  sponsor cards also send sponsor_viewable_impression
//   uiSurfaceParam       events send their interface label as source_surface, not
//                        source (app/utils/uiSurface.js). Changes reporting, so
//                        PREVIEW_FLAGS=all leaves it off: name it to build it.
const FLAGS = ["guideIconLinks", "guideAnswers", "viewableImpressions", "uiSurfaceParam"];
const NAMED_ONLY = new Set(["uiSurfaceParam"]);
const previewFlags = (process.env.PREVIEW_FLAGS || "").split(",").map((f) => f.trim()).filter(Boolean);
for (const f of [...previewFlags.filter((f) => f !== "all"), ...Object.keys(config.flags || {})]) {
  if (!FLAGS.includes(f)) throw new Error(`Unknown flag "${f}" (flags: ${FLAGS.join(", ")})`);
}
const flags = Object.fromEntries(
  FLAGS.map((f) => [f, config.flags?.[f] === true || (previewFlags.includes("all") && !NAMED_ONLY.has(f)) || previewFlags.includes(f)])
);
write("flags.json", flags);
if (Object.values(flags).some(Boolean)) console.log(`flags on: ${FLAGS.filter((f) => flags[f]).join(", ")}`);

function readSvg(file, { body = true } = {}) {
  const parts = svgParts(read(`public/icons/${file}`));
  if (!parts) throw new Error(`Unexpected SVG format: ${file}`);
  return { file, size: parts.size, ...(body && { body: parts.body }) };
}

// ---- Icons ---------------------------------------------------------------
const icons = JSON.parse(read("data/icons.json"));
const meta = JSON.parse(read("data/meta.json"));
const defaultFile = config.defaultFile;

const index = icons.map((icon) => {
  const styles = (icon.filled ? 1 : 0) + (icon.regular ? 2 : 0);
  // Older names (Lucide's aliases, e.g. home → house) are searchable too.
  const words = [...icon.keywords, ...(icon.aliases || []).map((a) => a.replace(/-/g, " "))];
  const row = [icon.slug, icon.name, styles, words.join(",")];
  const f = icon.filled && icon.filled !== defaultFile(icon.slug, "filled") ? icon.filled : 0;
  const r = icon.regular && icon.regular !== defaultFile(icon.slug, "regular") ? icon.regular : 0;
  if (f || r) row.push(f, r);
  // Designs with only Color or Light styles: a file to show in A–Z lists.
  if (!styles && (icon.color || icon.light)) row.push(0, 0, icon.color || icon.light);
  return row;
});

// Similar icons: shared name words count most, then shared keywords and (on
// sites with them) the same category, each weighted by how rare it is, so
// "temperature" links Celsius to Fahrenheit while "ui actions", shared by
// hundreds of icons, adds little. No alphabetical filler: an icon with few
// real matches lists fewer.
const RELATED = 12;
const listed = icons.map((i) => Boolean(i.filled || i.regular));
// Small words ("Zoom In", "Apps Add In") say nothing about what an icon shows.
const NAME_STOP = new Set(["in", "on", "at", "to", "of", "the", "a", "and", "for", "with", "by"]);
const nameTokens = icons.map((i) => new Set(i.name.toLowerCase().split(/\s+/).filter((t) => !NAME_STOP.has(t))));
const keywordSets = icons.map((i) => new Set(i.keywords));
const docFreq = {};
const count = (key) => (docFreq[key] = (docFreq[key] || 0) + 1);
icons.forEach((icon, i) => {
  if (!listed[i]) return;
  nameTokens[i].forEach((t) => count(`n:${t}`));
  keywordSets[i].forEach((k) => count(`k:${k}`));
  if (icon.category) count(`c:${icon.category}`);
});
const listedCount = listed.filter(Boolean).length;
// 0 for a word every icon has, up to about 1 for one shared by two icons.
const rarity = (key) => Math.max(0, Math.log(listedCount / (docFreq[key] || 1)) / Math.log(listedCount / 2));
function related(i) {
  const scores = [];
  icons.forEach((other, j) => {
    if (i === j || !listed[j]) return;
    let score = 0;
    for (const t of nameTokens[i]) {
      if (nameTokens[j].has(t)) score += 3 * rarity(`n:${t}`);
      else if (keywordSets[j].has(t)) score += rarity(`k:${t}`);
    }
    for (const k of keywordSets[i]) if (keywordSets[j].has(k)) score += rarity(`k:${k}`);
    if (icons[i].category && icons[i].category === other.category) score += 0.5 * rarity(`c:${other.category}`);
    if (other.legacy) score *= 0.8;
    if (score >= 0.6) scores.push([score, other.slug]);
  });
  return scores
    .sort((a, b) => b[0] - a[0] || a[1].localeCompare(b[1]))
    .slice(0, RELATED)
    .map(([, slug]) => slug);
}

// The same icon on each sister site (scripts/cross-links.mjs):
// twins[slug] = { [siteKey]: { slug, name, file } }.
const twins = {};
for (const sister of config.crossSites || []) {
  const others = JSON.parse(read(sister.data));
  const otherBySlug = new Map(others.map((o) => [o.slug, o]));
  for (const [mine, theirs] of Object.entries(matchSites(icons, config.kind, others, sister.kind))) {
    const o = otherBySlug.get(theirs);
    (twins[mine] ||= {})[sister.key] = { slug: theirs, name: o.name, file: o.regular || o.filled };
  }
}

const details = {};
icons.forEach((icon, i) => {
  details[icon.slug] = {
    ...(twins[icon.slug] && { twins: twins[icon.slug] }),
    description: icon.description,
    legacy: Boolean(icon.legacy),
    related: related(i),
    variants: icon.variants || {},
    ...(icon.filled && { filled: readSvg(icon.filled) }),
    ...(icon.regular && { regular: readSvg(icon.regular) }),
    // Color icons are shown as images; only the file and size are needed.
    ...(icon.color && { color: readSvg(icon.color, { body: false }) }),
    ...(icon.light && { light: readSvg(icon.light) }),
    // Extra per-icon fields a site's pages use (see its build.config.mjs).
    ...Object.fromEntries((config.detailFields || []).filter((f) => icon[f] != null).map((f) => [f, icon[f]])),
  };
});

// "About this icon" text (scripts/icon-copy.mjs). Material icons are listed
// most used first, so their position is their popularity rank.
const nameOf = new Map(icons.map((i) => [i.slug, i.name]));
const ranked = icons.some((i) => i.popularity);
icons.forEach((icon, i) => {
  details[icon.slug].usage = usageText({
    icon,
    kind: config.kind,
    similar: details[icon.slug].related.map((s) => nameOf.get(s)),
    twins: twins[icon.slug] || {},
    rank: ranked ? i + 1 : 0,
    total: listedCount,
    rarity,
  });
});

const colorIcons = icons.filter((i) => i.color).map((i) => [i.slug, i.name, i.color]);

// Tag pages: keywords that at least TAG_MIN listed icons share.
const TAG_MIN = config.tagMin;
const tagSlug = (keyword) => keyword.replace(/\s+/g, "-");
const tagMembers = {};
icons.forEach((icon, i) => {
  if (!listed[i]) return;
  for (const k of icon.keywords) {
    if (/^[a-z0-9]+(?: [a-z0-9]+)*$/.test(k) && k.length <= 30) (tagMembers[k] ||= []).push(icon.slug);
  }
});
// A site can drop generic keywords and cap the number of topic pages
// (keeping the ones shared by the most icons).
const tagEntries = Object.entries(tagMembers)
  .filter(([name, slugs]) => slugs.length >= TAG_MIN && !config.tagStop?.has(name))
  .sort(([, a], [, b]) => b.length - a.length)
  .slice(0, config.tagMax || Infinity);
// Category pages (/category/<slug>), from the category each icon has. A topic
// page for the same word would duplicate one, so it's dropped and redirected.
const categorySlug = (name) =>
  name.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const categories = {};
if (config.categoryPages) {
  // An icon can be in several categories (Lucide); `category` is its main one.
  icons.forEach((icon, i) => {
    if (!listed[i]) return;
    for (const name of icon.categories || (icon.category ? [icon.category] : [])) {
      (categories[categorySlug(name)] ||= { name, slugs: [] }).slugs.push(icon.slug);
    }
  });
  // Too few icons for a useful page (Google's "Brand" has two).
  for (const [slug, c] of Object.entries(categories)) if (c.slugs.length < TAG_MIN) delete categories[slug];
}
const redirects = [];
const tags = Object.fromEntries(
  tagEntries
    .sort(([a], [b]) => a.localeCompare(b))
    .filter(([name]) => {
      const cat = categorySlug(name);
      if (!categories[cat]) return true;
      redirects.push([`/tag/${tagSlug(name)}`, `/category/${cat}`]);
      return false;
    })
    .map(([name, slugs]) => [tagSlug(name), { name, slugs }])
);

const stats = {
  designs: icons.length,
  listed: listed.filter(Boolean).length,
  filled: icons.filter((i) => i.filled).length,
  regular: icons.filter((i) => i.regular).length,
  color: colorIcons.length,
  variants: icons.reduce(
    (n, i) => n + Object.values(i.variants || {}).reduce((m, v) => m + v.length, 0),
    0
  ),
  tags: Object.keys(tags).length,
  svgIcons: meta.svgIcons,
  upstreamCommit: meta.upstreamCommit,
  version: meta.version,
  updated: meta.updated,
};

// New icons, grouped by the import that added them (newest first).
const NEW_UPDATES = 12;
const byDate = {};
for (const icon of icons) {
  if (!icon.added) continue;
  const file = icon.regular || icon.filled || icon.color || icon.light;
  (byDate[icon.added] ||= []).push([icon.slug, icon.name, file || 0]);
}
const newIcons = Object.keys(byDate)
  .sort()
  .reverse()
  .slice(0, NEW_UPDATES)
  .map((date) => ({ date, icons: byDate[date] }));

// Segoe Fluent Icons and Segoe MDL2 Assets glyphs, each with the Fluent icon of the same name if
// there is one: [codePoint, name, fluentSlug | 0][].
if (config.segoe) {
  const snake = (n) => n.replace(/(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/g, "_").toLowerCase();
  const listedSlugs = new Set(icons.filter((i, n) => listed[n]).map((i) => i.slug));
  write(
    "segoe.json",
    JSON.parse(read("data/segoe-fluent-icons.json")).glyphs.map(([code, name]) => [code, name, listedSlugs.has(snake(name)) ? snake(name) : 0])
  );
  write(
    "segoe-mdl2.json",
    JSON.parse(read("data/segoe-mdl2-assets.json")).glyphs.map(([code, name]) => [code, name, listedSlugs.has(snake(name)) ? snake(name) : 0])
  );
}
// Homepage links: popular (or common) icons, the latest new icons, and the
// main categories or topics, so crawlers reach deep pages from the homepage.
{
  const bySlug = new Map(icons.map((i) => [i.slug, i]));
  const card = (i) => [i.slug, i.name, i.regular || i.filled];
  const popular = config.homeCommon
    ? config.homeCommon.map((s) => bySlug.get(s)).filter(Boolean)
    : icons.filter((i, n) => listed[n]).slice(0, 24);
  const groups = config.categoryPages
    ? Object.entries(categories).sort(([, a], [, b]) => b.slugs.length - a.slugs.length).map(([s, c]) => [`/category/${s}/`, c.name, c.slugs.length])
    : (config.homeTopics || []).filter((t) => tags[t]).map((t) => [`/tag/${t}/`, tags[t].name, tags[t].slugs.length]);
  write("home.json", {
    popularLabel: config.homeCommon ? "Common icons" : "Popular icons",
    popular: popular.map(card),
    newest: (newIcons[0]?.icons || []).slice(0, 12),
    newestDate: newIcons[0]?.date || "",
    groupsLabel: config.categoryPages ? "Categories" : "Topics",
    groups,
  });
}
write("index.json", index);
write("details.json", details);
write("new.json", newIcons);
write("color.json", colorIcons);
write("tags.json", tags);
if (config.categoryPages) {
  write("categories.json", categories);
  // Just the names, for icon pages (the full lists are only needed on category pages).
  write("category-names.json", Object.fromEntries(Object.entries(categories).map(([slug, c]) => [slug, c.name])));
}
// [slug, name, MUI component] for icons @mui/icons-material also has (popularity order).
if (icons.some((i) => i.mui)) write("mui.json", icons.filter((i) => i.mui).map((i) => [i.slug, i.name, i.mui]));
write("stats.json", stats);
// The agent API (agent/catalog.js): every design with its sizes per style,
// related icons and the keywords that have topic pages.
if (config.apiCatalog) {
  write("api-catalog.json", {
    versions: { svgIcons: meta.svgIcons, upstreamCommit: meta.upstreamCommit, updated: meta.updated },
    topics: Object.values(tags).map((t) => t.name),
    icons: icons.map((icon) => [
      icon.slug,
      icon.name,
      icon.description || "",
      icon.keywords.join(","),
      icon.variants || {},
      details[icon.slug].related.slice(0, 8),
      icon.legacy ? 1 : 0,
    ]),
  });
  // The CLI (packages/cli) as /cli.tgz, for `npx -y https://fluenticons.co/cli.tgz`.
  const packed = execFileSync("npm", ["pack", "./packages/cli", "--pack-destination", "app/generated/public", "--silent"], {
    cwd: new URL(".", root),
    encoding: "utf8",
  }).trim();
  renameSync(new URL(`public/${packed.split("\n").pop()}`, outDir), new URL("public/cli.tgz", outDir));
}
console.log(`icons: ${icons.length}, color: ${colorIcons.length}, tags: ${stats.tags}, variants: ${stats.variants}`);

// ---- UI icons ------------------------------------------------------------
// Keys are the same on every site (components refer to them); each site maps
// them to one of its own icon files.
write(
  "ui-icons.json",
  Object.fromEntries(Object.entries(config.uiIcons).map(([key, file]) => [key, readSvg(file).body]))
);

// ---- Guides --------------------------------------------------------------
function parseFrontMatter(source) {
  const match = source.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) throw new Error("Guide is missing front matter");
  const meta = Object.fromEntries(
    match[1].split("\n").map((line) => {
      const i = line.indexOf(":");
      return [line.slice(0, i).trim(), line.slice(i + 1).trim().replace(/^"|"$/g, "")];
    })
  );
  return { meta, body: match[2] };
}

// Flagged parts of a guide, resolved before the Markdown is rendered:
//   <!-- flag:NAME --> … <!-- /flag -->   kept only while that flag is on
//   <!-- icon-links: house, search -->    a row of links to those icons' pages
//   <!-- icon-links (Label): a, b -->     the same, with its own label
// (flag guideIconLinks). An unknown flag or icon stops the build. With the
// flags off, a guide renders exactly as it did without these comments.
const iconBySlug = new Map(icons.map((i) => [i.slug, i]));
const escapeHtml = (s) => String(s).replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]);
function iconLinks(label, names, file) {
  const links = names.split(",").map((n) => {
    const slug = n.trim().replace(/-/g, "_");
    const icon = iconBySlug.get(slug);
    if (!icon) throw new Error(`${file}: icon-links names "${n.trim()}", which isn't an icon`);
    const svg = icon.regular || icon.filled;
    return `<a href="/icon/${slug.replace(/_/g, "-")}/"><span class="icon-mask" style="--icon:url(/icons/${svg})" aria-hidden="true"></span>${escapeHtml(icon.name)}</a>`;
  });
  return `<p class="guide-icons not-prose"><span class="guide-icons-label">${escapeHtml(label)}</span> ${links.join(" ")}</p>`;
}
// Copyable code in guides: a fenced block right after <!-- copy: Label --> is
// shown like the CodeBlock component (label and a Copy button, wired up by
// GuideArticle.vue). It's held aside as a comment while Markdown renders, since
// blank lines in the code would end a raw HTML block. Guides without the
// comment render exactly as before.
const copyBlocks = [];
function copyableCode(body) {
  return body.replace(/\n<!-- copy: ([^>]+?) -->\n```\w*\n([\s\S]*?)\n```\n/g, (_, label, code) => {
    copyBlocks.push(
      `<figure class="not-prose my-4 overflow-hidden rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60">` +
        `<figcaption class="flex items-center justify-between border-b border-gray-200 dark:border-gray-700 px-4 py-1.5 text-xs text-gray-500 dark:text-gray-400">` +
        `<span class="font-mono">${escapeHtml(label)}</span>` +
        `<button type="button" data-copy-code class="inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 hover:text-gray-900 dark:hover:text-white">Copy</button>` +
        `</figcaption>` +
        `<pre class="overflow-x-auto px-4 py-3 text-[13px] leading-relaxed text-gray-800 dark:text-gray-100"><code>${escapeHtml(code)}</code></pre></figure>`
    );
    return `\n<!--copy-block:${copyBlocks.length - 1}-->\n`;
  });
}
const withCopyBlocks = (html) => html.replace(/<!--copy-block:(\d+)-->/g, (_, i) => copyBlocks[i]);

function applyFlags(body, file) {
  if (body.split("<!-- flag:").length !== body.split("<!-- /flag -->").length) throw new Error(`${file}: unclosed <!-- flag: … -->`);
  // Each comment is removed with its own line, so with the flags off the
  // Markdown is exactly what it would be without them.
  return body
    .replace(/<!-- flag:(\w+) -->\n([\s\S]*?)<!-- \/flag -->\n/g, (_, name, inner) => {
      if (!FLAGS.includes(name)) throw new Error(`${file}: unknown flag "${name}"`);
      return flags[name] ? inner : "";
    })
    .replace(/\n<!-- icon-links(?: \(([^)]+)\))?: ([^>]+?) -->\n/g, (_, label, names) => {
      const row = iconLinks(label || "Icons used in this example", names, file);
      return flags.guideIconLinks ? `\n${row}\n` : "";
    });
}

const guidesDir = new URL("content/guides/", root);
const guides = existsSync(guidesDir)
  ? readdirSync(guidesDir)
      .filter((f) => f.endsWith(".md"))
      .map((f) => {
        const { meta, body } = parseFrontMatter(readFileSync(new URL(f, guidesDir), "utf8"));
        return {
          slug: f.replace(/\.md$/, ""),
          // A guide can live at its own URL (front matter `path`) instead of /guides/<slug>.
          path: meta.path || `/guides/${f.replace(/\.md$/, "")}`,
          title: meta.title,
          // Optional: the full <title>, when it should differ from the heading.
          seoTitle: meta.seoTitle || "",
          description: meta.description,
          date: meta.date,
          updated: meta.updated || meta.date,
          order: Number(meta.order || 99),
          html: withCopyBlocks(marked.parse(copyableCode(applyFlags(body, f)))),
        };
      })
      .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title))
  : [];
write("guides.json", guides);
console.log(`guides: ${guides.length}`);

// ---- Routes + sitemap ----------------------------------------------------
function letterOf(name) {
  const c = name.charAt(0).toLowerCase();
  return /[a-z]/.test(c) ? c : "0-9";
}
const letters = [...new Set(icons.map((i) => letterOf(i.name)))].sort();

const indexable = [
  "/",
  ...config.extraRoutes,
  "/browse",
  ...letters.map((l) => `/browse/${l}`),
  "/tag",
  ...Object.keys(tags).map((t) => `/tag/${t}`),
  ...(config.categoryPages ? ["/category", ...Object.keys(categories).map((c) => `/category/${c}`)] : []),
  ...(newIcons.length ? ["/new"] : []),
  ...icons.map((i) => `/icon/${i.slug.replace(/_/g, "-")}`),
  "/guides",
  ...guides.map((g) => g.path),
  "/about",
  "/contact",
  "/license",
  "/terms",
  "/privacy-policy",
];
// /new is always prerendered (it shows an empty state until an update adds
// icons) but only listed in the sitemap once it has icons.
write("routes.json", [...indexable, ...(newIcons.length ? [] : ["/new"]), "/favorites"]);

// Social preview images for icon pages. Cloudflare Pages allows 20,000 files
// per deployment; each page is two files (HTML + payload) and each icon two
// SVGs, so images go to the most used icons (the data is in popularity order)
// while the total stays under 19,000. Icons without one use /social.png.
if (config.ogImages) {
  const { renderOgImages } = await import("./og/render.mjs");
  const ogDir = new URL("public/og/", outDir);
  rmSync(ogDir, { recursive: true, force: true });
  mkdirSync(ogDir, { recursive: true });
  const expected = 2 * (indexable.length + 2) + icons.filter((i) => i.filled).length + icons.filter((i) => i.regular).length + 150;
  const chosen = icons.filter((i) => i.regular && listed[icons.indexOf(i)]).slice(0, Math.max(0, 19000 - expected));
  renderOgImages(
    chosen.map((i) => ({ slug: i.slug, name: i.name, category: i.category, body: details[i.slug].regular.body })),
    ogDir,
    new URL(SITE).hostname,
    config.ogImages
  );
  for (const i of chosen) details[i.slug].og = true;
  write("details.json", details);
  console.log(`og images: ${chosen.length} (expected site files: ${expected + chosen.length})`);
}

// Cloudflare Pages redirects for URLs that moved (sites with categoryPages;
// fluenticons.co keeps its own public/_redirects).
if (config.categoryPages) {
  for (const g of guides) if (g.path !== `/guides/${g.slug}`) redirects.push([`/guides/${g.slug}`, g.path]);
  write(
    "public/_redirects",
    redirects.map(([from, to]) => `${from} ${to}/ 301\n${from}/ ${to}/ 301`).join("\n") + "\n"
  );
}

const url = (path) => `${SITE}${path === "/" ? "/" : `${path}/`}`;

// ---- RSS feed of new icons ---------------------------------------------------
const escapeXml = (s) =>
  String(s).replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]);
const longDate = (date) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const feedItems = newIcons.map(({ date, icons: added }) => {
  const link = `${SITE}/new/#${date}`;
  const list = added
    .slice(0, 100)
    .map(([slug, name]) => `<li><a href="${url(`/icon/${slug.replace(/_/g, "-")}`)}">${escapeXml(name)}</a></li>`)
    .join("");
  const more = added.length > 100 ? `<p>…and ${added.length - 100} more.</p>` : "";
  return `    <item>
      <title>${config.feed.item(added.length)} (${longDate(date)})</title>
      <link>${link}</link>
      <guid isPermaLink="true">${link}</guid>
      <pubDate>${new Date(`${date}T12:00:00Z`).toUTCString()}</pubDate>
      <description>${escapeXml(`<ul>${list}</ul>${more}`)}</description>
    </item>`;
});
write(
  "public/feed.xml",
  `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${config.feed.title}</title>
    <link>${SITE}/new/</link>
    <atom:link href="${SITE}/feed.xml" rel="self" type="application/rss+xml"/>
    <description>${config.feed.description}</description>
    <language>en</language>
${feedItems.join("\n")}
  </channel>
</rss>
`
);
// Pages built from the icon data change when it's re-imported; guides carry
// their own date (`updated`, else `date`). Other pages (about, legal) have no reliable date.
const dataPage = config.dataPage;
const lastmod = (path) => {
  // A site can date single hand-edited pages (pageUpdated: { "/path": "YYYY-MM-DD" });
  // the later of that and the page's other date wins.
  const own = config.pageUpdated?.[path];
  const other = lastmodFromData(path);
  return [own, other].filter(Boolean).sort().pop() || null;
};
for (const p of Object.keys(config.pageUpdated || {})) {
  if (!indexable.includes(p)) throw new Error(`pageUpdated: ${p} is not an indexable route`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(config.pageUpdated[p])) throw new Error(`pageUpdated: bad date for ${p}`);
}
const lastmodFromData = (path) => {
  const guide = guides.find((g) => path === g.path);
  if (guide) return guide.updated;
  if (path === "/guides") return guides.map((g) => g.updated).sort().pop();
  if (path === "/new") return newIcons[0]?.date || null;
  if (!dataPage.test(path)) return null;
  // A site can set templateUpdated ({ pages, date }) when a page template
  // changes, so the sitemap tells crawlers those pages changed even without a
  // data re-import.
  const t = config.templateUpdated;
  return [meta.updated, t?.pages.test(path) && t.date].filter(Boolean).sort().pop();
};
// A site can take pages out of search while keeping them live (indexTrim): every
// page whose path matches `drop`, and every icon page outside the `icons` most
// popular plus `keepIcons`. Those pages get "noindex, follow" (useSeo, and the
// icon page through indexed-icons.json) and leave the sitemap.
const trim = config.indexTrim;
const keptIcons = trim?.icons
  ? new Set([
      ...[...icons]
        .filter((i) => i.popularity)
        .sort((a, b) => b.popularity - a.popularity)
        .slice(0, trim.icons)
        .map((i) => i.slug.replace(/_/g, "-")),
      ...(trim.keepIcons || []),
    ])
  : null;
for (const slug of trim?.keepIcons || []) {
  if (!indexable.includes(`/icon/${slug}`)) throw new Error(`indexTrim.keepIcons: ${slug} is not an icon page`);
}
const trimmed = (path) =>
  Boolean(trim) && ((trim.drop && trim.drop.test(path)) || (keptIcons && path.startsWith("/icon/") && !keptIcons.has(path.slice(6))));
for (const p of Object.keys(config.pageUpdated || {})) {
  if (trimmed(p)) throw new Error(`pageUpdated: ${p} is taken out of search by indexTrim`);
}
write("index-policy.json", { drop: trim?.drop?.source ?? null });
write("indexed-icons.json", keptIcons ? [...keptIcons].sort() : null);
const inSitemap = indexable.filter((p) => !trimmed(p));
if (trim) console.log(`indexTrim: ${inSitemap.length} of ${indexable.length} routes stay in search`);
write(
  "public/sitemap.xml",
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${inSitemap
    .map((p) => {
      const date = lastmod(p);
      return `  <url><loc>${url(p)}</loc>${date ? `<lastmod>${date}</lastmod>` : ""}</url>`;
    })
    .join("\n")}\n</urlset>\n`
);
console.log(`routes: ${indexable.length + 1}`);
