<template>
  <article class="container mx-auto px-4 sm:px-8 py-8">
    <nav class="text-sm text-gray-500 mb-6" aria-label="Breadcrumb">
      <NuxtLink to="/guides/" class="hover:underline">Guides</NuxtLink>
      <span class="mx-2">/</span>
      <span>{{ guide.title }}</span>
    </nav>
    <div class="prose dark:prose-invert max-w-3xl">
      <h1>{{ guide.title }}</h1>
      <p class="text-sm text-gray-500">By Colton Griffith · Updated <time :datetime="guide.date">{{ formattedDate }}</time></p>
      <section aria-labelledby="subset-heading" class="not-prose my-8 rounded-xl border border-gray-200 dark:border-gray-700 p-4 sm:p-6">
        <h2 id="subset-heading" class="text-xl font-semibold">Material Symbols font optimizer</h2>
        <p class="mt-2 text-gray-600 dark:text-gray-300">Choose the icons and style your project needs. Copy a stylesheet that loads only those icons.</p>
        <form class="mt-5 space-y-4" @submit.prevent="generate">
          <div>
            <label for="subset-search" class="block font-medium mb-1">Find an icon</label>
            <input id="subset-search" v-model="search" type="search" autocomplete="off" placeholder="e.g. arrow_back" class="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 dark:border-gray-600 dark:bg-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500" @keydown.enter.prevent="addSearchMatch" />
            <div v-if="suggestions.length" class="mt-2 flex flex-wrap gap-2" aria-label="Matching icons">
              <button v-for="name in suggestions" :key="name" type="button" @click="addIcon(name)" class="rounded-md border border-gray-200 dark:border-gray-600 px-2.5 py-1 text-sm hover:bg-gray-100 dark:hover:bg-gray-800">{{ name }} +</button>
            </div>
            <p v-else-if="search.trim()" class="text-sm text-gray-500 mt-1">No additional matching icon names.</p>
            <p v-if="searchNotice" role="status" class="mt-1 text-sm text-gray-500">{{ searchNotice }}</p>
          </div>
          <div>
            <label for="subset-icons" class="block font-medium mb-1">Icon names</label>
            <textarea id="subset-icons" v-model="input" rows="3" maxlength="2000" aria-describedby="subset-help" class="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 dark:border-gray-600 dark:bg-gray-800 font-mono text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500" />
            <p id="subset-help" class="text-sm text-gray-500 mt-1">Paste names separated by commas, spaces or new lines. Up to 50 icons; duplicates are removed.</p>
          </div>
          <div class="grid sm:grid-cols-2 gap-4">
            <div>
              <label for="subset-style" class="block font-medium mb-1">Style</label>
              <select id="subset-style" v-model="style" class="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 dark:border-gray-600 dark:bg-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
                <option>Outlined</option><option>Rounded</option><option>Sharp</option>
              </select>
            </div>
            <div class="flex items-end">
              <label class="flex gap-2 items-center py-2 text-sm"><input type="checkbox" v-model="variableFill" class="rounded" /> Include both filled and unfilled states</label>
            </div>
          </div>
          <button type="submit" class="rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 font-medium">Generate optimized code</button>
          <p v-if="error" role="alert" class="text-sm text-red-700 dark:text-red-400 break-words">{{ error }}</p>
        </form>
        <div v-if="result && !dirty" class="mt-6" aria-live="polite">
          <p class="text-sm text-gray-600 dark:text-gray-300">{{ result.count }} unique {{ result.count === 1 ? 'icon' : 'icons' }} · {{ result.style }}</p>
          <CodeBlock :key="'html-' + generation" :code="result.html" label="HTML stylesheet" @copy="recordCopy('html')" />
          <CodeBlock :key="'css-' + generation" :code="result.css" label="CSS" @copy="recordCopy('css')" />
          <p class="text-sm text-gray-500">The actual font payload depends on the selected icons and variations. Test all icons that your application uses, including ones shown later.</p>
        </div>
        <p v-else-if="dirty && !error" class="mt-4 text-sm text-gray-500" role="status">Generate again to update the code after changing your selection.</p>
      </section>
      <div v-html="guide.html" @click="copyCode"></div>
      <SponsorCard variant="inline" placement="guide" class="not-prose my-10" />
      <hr />
      <p>Find the icons mentioned here with <NuxtLink to="/">icon search</NuxtLink>, or <NuxtLink to="/guides/">read another guide</NuxtLink>.</p>
    </div>
  </article>
</template>

<script setup>
import site from "~/site.js";
import { track } from "../../../../../app/utils/analytics.js";
import { buildSubset, parseNames } from "../../utils/materialSubset.mjs";

const slug = "reduce-material-symbols-font-size";
const { data: guide } = await useAsyncData(`guide-${slug}`, async () => {
  const { default: all } = await import("~/generated/guides.json");
  return all.find((g) => g.slug === slug) || null;
});
if (!guide.value) throw createError({ statusCode: 404, statusMessage: "Guide not found", fatal: true });
const { data: names } = await useAsyncData("material-subset-names", async () => {
  const { default: index } = await import("~/generated/index.json");
  return index.map((row) => row[0]);
});
const allowed = computed(() => new Set(names.value || []));
const input = ref("home, menu, search, settings");
const search = ref("");
const searchNotice = ref("");
const style = ref("Outlined");
const variableFill = ref(false);
const error = ref("");
const result = ref(null);
const signature = ref("");
const generation = ref(0);
const currentSignature = computed(() => JSON.stringify([input.value, style.value, variableFill.value]));
const dirty = computed(() => result.value && currentSignature.value !== signature.value);
const suggestions = computed(() => {
  const term = search.value.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (!term) return [];
  const chosen = new Set(parseNames(input.value));
  return (names.value || []).filter((name) => name.includes(term) && !chosen.has(name)).slice(0, 10);
});
function addIcon(name) {
  const original = input.value.trim();
  input.value = original ? `${original.replace(/[,\s]+$/, "")}, ${name}` : name;
  search.value = "";
  searchNotice.value = "";
  error.value = "";
}
function addSearchMatch() {
  const term = search.value.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (suggestions.value.includes(term)) addIcon(term);
  else if (suggestions.value.length === 1) addIcon(suggestions.value[0]);
  else searchNotice.value = suggestions.value.length ? "Choose a matching icon below." : "No new matching icon. Try another name.";
}
watch(search, () => { searchNotice.value = ""; });
watch([input, style, variableFill], () => { error.value = ""; });
function generate() {
  error.value = "";
  try {
    result.value = buildSubset(input.value, style.value, variableFill.value, allowed.value);
    signature.value = currentSignature.value;
    generation.value += 1;
    track("font_subset_generate", { icon_count: result.value.count, symbol_style: style.value.toLowerCase(), variable_fill: variableFill.value ? 1 : 0 });
  } catch (err) {
    result.value = null;
    error.value = err.message;
  }
}
function recordCopy(format) {
  if (dirty.value || !result.value) return;
  track("font_subset_copy", { icon_count: result.value.count, symbol_style: result.value.style.toLowerCase(), format });
}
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
  } catch (err) { toast.error(err.message); }
}
const formattedDate = new Date(`${guide.value.date}T00:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
useSeo({ title: guide.value.title, description: guide.value.description, path: guide.value.path, type: "article" });
useAdsense();
useJsonLd({
  "@context": "https://schema.org", "@type": "Article",
  headline: guide.value.title, description: guide.value.description,
  datePublished: guide.value.date, dateModified: guide.value.updated || guide.value.date,
  author: { "@type": "Person", name: "Colton Griffith" },
  publisher: { "@type": "Organization", name: site.name, url: `${SITE_URL}/` },
  mainEntityOfPage: `${SITE_URL}${guide.value.path}/`
});
</script>
