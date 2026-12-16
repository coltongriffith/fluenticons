<template>
  <div>
    <IconGrid :variant="site.grids[0].variant" />
    <HomeContent />
  </div>
</template>

<script setup>
import site from "~/site.js";

// A site's homeTitle changes the homepage's <title> only; social cards keep defaultTitle.
useSeo({ path: "/", fullTitle: site.homeTitle, socialTitle: site.homeTitle && site.defaultTitle });
useAdsense();
useJsonLd({
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: site.name,
  url: `${SITE_URL}/`,
  description: SITE_DESCRIPTION,
});
</script>
