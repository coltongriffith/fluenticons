<template>
  <article class="container mx-auto px-4 sm:px-8 py-8">
    <nav class="text-sm text-gray-500 mb-6" aria-label="Breadcrumb">
      <NuxtLink to="/guides/" class="hover:underline">Guides</NuxtLink>
      <span class="mx-2">/</span>
      <span>{{ guide.title }}</span>
    </nav>
    <div class="prose dark:prose-invert max-w-3xl">
      <h1>{{ guide.title }}</h1>
      <p class="text-sm text-gray-500">
        By Colton Griffith · Updated <time :datetime="guide.date">{{ formattedDate }}</time>
      </p>
      <div v-html="guide.html" @click="copyCode"></div>
      <SponsorCard variant="inline" placement="guide" class="not-prose my-10" />
      <hr />
      <p>
        Find the icons mentioned here with the <NuxtLink to="/">icon search</NuxtLink>, or
        <NuxtLink to="/guides/">read another guide</NuxtLink>.
      </p>
    </div>
  </article>
</template>

<script setup>
import site from "~/site.js";

// A guide from content/guides, shown at /guides/<slug> or at its own path.
const props = defineProps({ slug: { type: String, required: true } });
const slug = props.slug;

const { data: guide } = await useAsyncData(`guide-${slug}`, async () => {
  const { default: all } = await import("~/generated/guides.json");
  return all.find((g) => g.slug === slug) || null;
});
if (!guide.value) {
  throw createError({ statusCode: 404, statusMessage: "Guide not found", fatal: true });
}

// Copy buttons on code blocks marked <!-- copy: Label --> in the guide's
// Markdown (scripts/build-icon-data.mjs), like the CodeBlock component.
const toast = useToast();
async function copyCode(event) {
  const button = event.target.closest?.("[data-copy-code]");
  if (!button) return;
  const code = button.closest("figure")?.querySelector("code")?.textContent;
  if (code == null) return;
  try {
    await navigator.clipboard.writeText(code);
    button.textContent = "Copied";
    setTimeout(() => (button.textContent = "Copy"), 1500);
  } catch (err) {
    toast.error(err.message);
  }
}

const formattedDate = new Date(`${guide.value.date}T00:00:00Z`).toLocaleDateString("en-US", {
  year: "numeric",
  month: "long",
  day: "numeric",
  timeZone: "UTC",
});

useSeo({
  title: guide.value.title,
  fullTitle: guide.value.seoTitle || undefined,
  description: guide.value.description,
  path: guide.value.path,
  type: "article",
});
useAdsense();
useJsonLd({
  "@context": "https://schema.org",
  "@type": "Article",
  headline: guide.value.title,
  description: guide.value.description,
  datePublished: guide.value.date,
  dateModified: guide.value.updated || guide.value.date,
  author: { "@type": "Person", name: "Colton Griffith" },
  publisher: { "@type": "Organization", name: site.name, url: `${SITE_URL}/` },
  mainEntityOfPage: `${SITE_URL}${guide.value.path}/`,
});
</script>
