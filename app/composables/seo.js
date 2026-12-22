import { stats, roughCount } from "./icons";
import site from "~/site.js";
import sponsorConfig from "~/sponsor";
import { isLive, sponsorList } from "../utils/sponsor";
import indexPolicy from "~/generated/index-policy.json";

const SITE_NAME = site.name;
const ADSENSE_CLIENT = site.adsenseClient;
// Sections a site keeps live but out of search (indexTrim in its build config).
const DROP = indexPolicy.drop ? new RegExp(indexPolicy.drop) : null;

export const SITE_DESCRIPTION = site.description(stats, roughCount);

// Title, description, canonical URL and social tags for a page.
// `path` is the route path without a trailing slash ("/" for the homepage).
// `fullTitle` replaces the "<title> | <site name>" pattern; `socialTitle`, when
// given, is used for og:title and twitter:title instead of it.
export function useSeo({ title, fullTitle, socialTitle, description = SITE_DESCRIPTION, path, noindex = false, type = "website", image = "/social.png" }) {
  const url = `${SITE_URL}${path === "/" ? "/" : `${path}/`}`;
  noindex ||= Boolean(DROP?.test(path));
  fullTitle ||= title ? `${title} | ${SITE_NAME}` : site.defaultTitle;
  useHead({
    title: fullTitle,
    link: noindex ? [] : [{ rel: "canonical", href: url }],
    meta: noindex ? [{ name: "robots", content: "noindex, follow" }] : [],
  });
  useSeoMeta({
    description,
    ogTitle: socialTitle || fullTitle,
    ogDescription: description,
    ogUrl: url,
    ogType: type,
    ogImage: `${SITE_URL}${image}`,
    twitterCard: "summary_large_image",
    twitterTitle: socialTitle || fullTitle,
    twitterDescription: description,
  });
}

export function useJsonLd(data) {
  useHead({
    script: [{ type: "application/ld+json", innerHTML: JSON.stringify(data) }],
  });
}

// Loads Google AdSense (Auto ads) on pages with real content. Utility pages
// (favorites, 404, legal pages) don't call this, so no ads are shown there.
// Off while any sponsor is running (app/sponsor.ts, as of the build): sponsor
// slots are sold without other ads next to them. Off on a site with no
// adsenseClient (materialicons.co).
export function useAdsense() {
  if (!ADSENSE_CLIENT || sponsorList(sponsorConfig).some((s) => isLive(s))) return;
  useHead({
    script: [
      {
        key: "adsense",
        src: `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`,
        async: true,
        crossorigin: "anonymous",
      },
    ],
  });
}

// CollectionPage with an ItemList of the icons a listing page links to.
export function useCollectionJsonLd({ name, description, path, items }) {
  useJsonLd({
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name,
    description,
    url: `${SITE_URL}${path}/`,
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: items.length,
      itemListElement: items.map((item, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: item.name,
        url: `${SITE_URL}${item.path}`,
      })),
    },
  });
}
