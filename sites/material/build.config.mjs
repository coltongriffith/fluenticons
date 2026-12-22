// Settings for scripts/build-icon-data.mjs when building materialicons.co
// (`node scripts/build-icon-data.mjs sites/material`).
export default {
  root: new URL("./", import.meta.url),
  url: "https://materialicons.co",
  defaultFile: (slug, style) => (style === "filled" ? `${slug}-fill.svg` : `${slug}.svg`),
  extraRoutes: ["/filled", "/sponsor", "/material-symbols", "/mui-material-icons", "/angular-material-icons"],
  dataPage: /^\/(?:$|filled|browse|tag|category|icon\/)/,
  // Last change to the icon page template (readable titles on every icon page).
  templateUpdated: { pages: /^\/icon\//, date: "2026-11-24" },
  // Single pages edited by hand since: the /material-symbols/ decision table and
  // the three "When to use it" pilot icons (app/icon-usage.js), Dec 16, 2026.
  pageUpdated: {
    "/material-symbols": "2026-12-16",
    "/icon/close-fullscreen": "2026-12-16",
    "/icon/arrow-upward": "2026-12-16",
    "/icon/mobile-lock-portrait": "2026-12-16",
  },
  // /category/<name> pages from each icon's Google category (see build-icon-data.mjs).
  categoryPages: true,
  // Google indexed few of the ~3,900 icon pages and keeps dropping more, so only
  // the strongest pages stay in search: the 400 most popular icons (Google's
  // popularity score), the pilot icons and the icons already showing in Google
  // results (Nov–Dec 2026). Tag and browse pages go too. Every page stays live
  // and linked; the rest get "noindex, follow" and leave the sitemap. Delete
  // indexTrim to undo.
  indexTrim: {
    icons: 400,
    keepIcons: [
      "close-fullscreen", "arrow-upward", "mobile-lock-portrait",
      "healing", "apparel", "arrow-menu-close", "factory", "graph-5", "power", "wifi-protected-setup",
      "function", "cell-merge", "single-arrow", "list-2", "polymer", "how-to-reg", "lightbulb",
      "expand-circle-down", "language-gb-english", "keyboard-arrow-left", "family-group", "bomb",
    ],
    drop: /^\/(?:tag|browse)(?:\/|$)/,
  },
  // Which icon set this is, and the sister sites whose matching icons icon
  // pages link to ("Also in …"; see build-icon-data.mjs).
  kind: "material",
  // Additions that stay off until reviewed (FLAGS in scripts/build-icon-data.mjs).
  flags: { guideIconLinks: false, guideAnswers: false, viewableImpressions: true, uiSurfaceParam: false },
  crossSites: [
    { key: "fluent", kind: "fluent", data: "../../data/icons.json" },
    { key: "lucide", kind: "lucide", data: "../lucide/data/icons.json" },
  ],
  // Social preview images for icon pages (public/og/<slug>.png), with this text.
  ogImages: { label: "Material Icons & Symbols", formats: "SVG · JSX · MUI · Flutter · Font" },
  // Google tags icons generously; topic pages need at least 15 icons, and
  // the 250 largest topics are kept.
  tagMin: 15,
  tagMax: 250,
  tagStop: new Set(["other", "outlined", "rounded", "sharp", "google", "material"]),
  detailFields: ["category", "popularity", "codepoint", "flutter", "mui", "flutterIcon"],
  uiIcons: {
    search_24_filled: "search.svg",
    position_backward_24_filled: "swap_horiz.svg",
    weather_sunny_24_regular: "light_mode.svg",
    weather_moon_24_regular: "dark_mode.svg",
    heart_24_regular: "favorite.svg",
    heart_24_filled: "favorite-fill.svg",
    copy_24_regular: "content_copy.svg",
    arrow_download_24_regular: "download.svg",
    folder_24_regular: "folder.svg",
    chevron_down_24_regular: "keyboard_arrow_down.svg",
    balloon_24_regular: "search_off.svg",
    sticker_24_regular: "interests.svg",
    dismiss_24_regular: "close.svg",
    open_24_regular: "open_in_new.svg",
    checkmark_24_regular: "check.svg",
    megaphone_loud_24_regular: "campaign.svg",
  },
  feed: {
    title: "New Material icons | Materialicons",
    item: (n) => `${n} new Material Symbol${n === 1 ? "" : "s"}`,
    description: "New icons in Google's Material Symbols, as they're added to Materialicons.",
  },
};
