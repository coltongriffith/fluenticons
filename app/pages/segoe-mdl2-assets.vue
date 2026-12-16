<template>
  <div class="container mx-auto px-4 sm:px-8 py-8">
    <nav class="text-sm text-gray-500 mb-6" aria-label="Breadcrumb">
      <NuxtLink to="/" class="hover:underline">Icons</NuxtLink>
      <span class="mx-2">/</span>
      <NuxtLink to="/microsoft-icons/" class="hover:underline">Microsoft icons</NuxtLink>
      <span class="mx-2">/</span>
      <span>Segoe MDL2 Assets</span>
    </nav>

    <div class="prose dark:prose-invert max-w-3xl">
      <h1>Segoe MDL2 Assets glyph list</h1>
      <p>
        Segoe MDL2 Assets is the Windows 10 icon font. It replaced Segoe UI Symbol in Windows 10,
        and Windows 11 replaced it in turn with
        <NuxtLink to="/segoe-fluent-icons/">Segoe Fluent Icons</NuxtLink>, which Microsoft now
        recommends. MDL2 still ships with Windows, so it matters when an app has to look right on
        Windows 10, sets the font by name, or is older code you're maintaining.
      </p>
      <p>
        Below are all {{ glyphs.length.toLocaleString("en-US") }} glyphs Microsoft documents for
        the font, with their names and Unicode code points ({{ glyphs[0][0] }} to
        {{ glyphs.at(-1)[0] }}). Search by name, such as <em>Setting</em>, or by code in any common
        form: <code>E713</code>, <code>U+E713</code>, <code>0xE713</code> or
        <code>&amp;#xE713;</code>.
      </p>
      <p class="text-sm">
        Quick links: <a href="#list">Glyph list</a> · <a href="#xaml">Use it in XAML</a> ·
        <a href="#get">Get the font</a> · <a href="#fluent">MDL2 vs. Segoe Fluent Icons</a>
      </p>
    </div>

    <!-- Glyph list -->
    <section id="list" class="my-10 max-w-5xl" aria-labelledby="list-heading">
      <h2 id="list-heading" class="text-2xl font-bold mb-2">Segoe MDL2 Assets icon list</h2>
      <p class="text-gray-600 dark:text-gray-300 mb-4 max-w-3xl">
        The name and code of every glyph always show. The glyphs themselves show only when Segoe
        MDL2 Assets is installed on your computer, as it is on Windows 10 and Windows 11; this
        site doesn't serve the font.
        <template v-if="matched"> {{ matched }} glyphs share their name with a Fluent UI System Icon, a free SVG you can use anywhere.</template>
      </p>
      <label for="mdl2-search" class="sr-only">Search Segoe MDL2 Assets glyphs</label>
      <input
        id="mdl2-search"
        v-model="query"
        type="search"
        placeholder="Search, e.g. setting, wifi or E713"
        class="w-full max-w-md mb-4 rounded-lg border dark:border-gray-700 bg-white dark:bg-gray-800 px-4 py-2"
      />
      <p class="text-sm text-gray-500 mb-3" aria-live="polite">
        <template v-if="!shown.length">No glyphs match “{{ query.trim() }}”. Try part of a name, such as “nav”, or a code such as E700.</template>
        <template v-else-if="shown.length === glyphs.length">{{ glyphs.length.toLocaleString("en-US") }} glyphs</template>
        <template v-else>{{ shown.length }} of {{ glyphs.length.toLocaleString("en-US") }} glyphs</template>
      </p>
      <p v-if="fontChecked && !fontInstalled" class="text-sm text-gray-500 mb-3">
        Segoe MDL2 Assets isn't installed on this device, so the glyph previews are hidden. Names,
        codes and copy still work.
      </p>
      <div v-show="shown.length" class="relative overflow-x-auto rounded-lg border dark:border-gray-700">
        <table class="glyphs w-full text-sm">
          <thead class="bg-gray-50 dark:bg-gray-800 text-left">
            <tr>
              <th v-if="fontInstalled">Glyph</th>
              <th>Unicode</th>
              <th>Name</th>
              <th>Fluent SVG</th>
              <th><span class="sr-only">Copy</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="[code, name, fluent] in shown" :key="code">
              <td v-if="fontInstalled"><span class="mdl2-glyph" aria-hidden="true">{{ String.fromCodePoint(parseInt(code, 16)) }}</span></td>
              <td><code>{{ code }}</code></td>
              <td>{{ name }}</td>
              <td><NuxtLink v-if="fluent" :to="slugToPath(fluent)">{{ fluent }}</NuxtLink></td>
              <td><button type="button" :aria-label="`Copy ${name} (&#x${code};)`" @click="copy(code, name)">Copy &amp;#x{{ code }};</button></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="text-xs text-gray-500 mt-3">
        Names and code points from Microsoft's
        <a href="https://learn.microsoft.com/windows/apps/design/iconography/segoe-ui-symbol-font" class="underline" rel="noopener">Segoe MDL2 Assets icons</a>
        documentation, which notes that the font has more glyphs than it lists. A code point
        identifies a glyph in this font only. Microsoft marks glyphs from E000 to E5FF as legacy.
      </p>
    </section>

    <div class="prose dark:prose-invert max-w-3xl">
      <h2 id="xaml">Use Segoe MDL2 Assets in XAML</h2>
      <p>
        In WinUI 3 and UWP, show a glyph with a <code>FontIcon</code>. To get the MDL2 glyph on
        every Windows version, name the font explicitly. To get the current system icon instead,
        use the <code>SymbolThemeFontFamily</code> theme resource: it's Segoe Fluent Icons by
        default, and Microsoft's
        <a href="https://learn.microsoft.com/windows/windows-app-sdk/api/winrt/microsoft.ui.xaml.controls.fonticon" rel="noopener">WinUI 3 FontIcon documentation</a>
        says it falls back to Segoe MDL2 Assets when the app runs on Windows 10, version 20H2 or
        earlier, where Segoe Fluent Icons isn't available.
      </p>
    </div>
    <div class="max-w-3xl">
      <CodeBlock :code="XAML" label="WinUI 3 / UWP (XAML)" @copy="track('copy_code', { icon: 'GlobalNavigationButton', platform: 'segoe_mdl2' })" />
    </div>
    <div class="prose dark:prose-invert max-w-3xl">
      <p>
        <code>E700</code> is the navigation (hamburger) menu glyph in both fonts:
        <em>GlobalNavigationButton</em> in Segoe MDL2 Assets and <em>GlobalNavButton</em> in
        Segoe Fluent Icons, so the theme-resource example shows the same symbol on Windows 10 and
        Windows 11. Names can differ between the two fonts, and Microsoft documents each font
        separately, so check a glyph in both lists before relying on the fallback.
      </p>
      <p>
        Microsoft designed the font as a set of same-sized icons, not for use inside running
        text. Most glyphs are in the Unicode Private Use Area, so they only appear where the font
        is set explicitly; without it, readers see an empty box or nothing.
      </p>

      <h2 id="get">Get Segoe MDL2 Assets</h2>
      <ul>
        <li><strong>Windows 10 and 11:</strong> nothing to download, the font comes with Windows.</li>
        <li>
          <strong>Mac:</strong> download Microsoft's
          <a href="https://aka.ms/SegoeFonts" rel="noopener">Segoe UI and MDL2 icon fonts</a> and install them.
        </li>
      </ul>
      <p>
        Fonts that come with Windows can't be redistributed: Microsoft's
        <a href="https://learn.microsoft.com/typography/fonts/font-faq" rel="noopener">font redistribution FAQ</a>
        rules out copying them to a web server, converting them to web fonts and bundling them in
        apps. A website can list the font in a CSS font stack, so it's used on Windows devices that
        have it, which is how the previews above work. For icons that every visitor sees, use
        <NuxtLink to="/">Fluent UI System Icons</NuxtLink>: Microsoft's open-source set, MIT
        licensed, as SVG, React components and fonts.
      </p>

      <h2 id="fluent">Segoe MDL2 Assets vs. Segoe Fluent Icons</h2>
      <p>
        For an app that targets Windows 11, use the
        <NuxtLink to="/segoe-fluent-icons/">Segoe Fluent Icons glyph list</NuxtLink>, through
        <code>SymbolIcon</code> or <code>SymbolThemeFontFamily</code>. Use Segoe MDL2 Assets when
        you need the Windows 10 look on purpose, or to look up a code in an existing app. The
        <NuxtLink to="/guides/winui-icons/">WinUI icons guide</NuxtLink> covers
        <code>SymbolIcon</code>, <code>FontIcon</code> and SVG icons, and
        <NuxtLink to="/microsoft-icons/">Microsoft's icon sets</NuxtLink> explains how these fonts
        relate to Fluent UI System Icons and the Office UI Fabric (Fabric MDL2) icons, a different
        font despite the similar name.
      </p>
    </div>
  </div>
</template>

<script setup>
import glyphs from "~/generated/segoe-mdl2.json";
import { track } from "../utils/analytics";

const XAML = `<!-- Always Segoe MDL2 Assets -->
<FontIcon FontFamily="Segoe MDL2 Assets" Glyph="&#xE700;" />

<!-- The system icon font: Segoe Fluent Icons, or Segoe MDL2 Assets
     on Windows 10 version 20H2 or earlier -->
<FontIcon FontFamily="{StaticResource SymbolThemeFontFamily}" Glyph="&#xE700;" />`;

const toast = useToast();
const query = ref("");
const matched = glyphs.filter((g) => g[2]).length;
// Accepts E700, U+E700, 0xE700,  and &#xE700; for codes; names ignore
// case and spaces ("global nav" finds GlobalNavigationButton).
const shown = computed(() => {
  const q = query.value.trim().toLowerCase().replace(/^(?:u\+|&#x|\\u|0x)/, "").replace(/[\s;]/g, "");
  if (!q) return glyphs;
  return glyphs.filter(([code, name, fluent]) => code.toLowerCase().includes(q) || name.toLowerCase().includes(q) || (fluent && fluent.replace(/_/g, "").includes(q)));
});

// Glyphs only render with the font installed locally (it isn't served from
// here), so the column appears when a glyph measures differently from the
// fallback font.
const fontInstalled = ref(false);
const fontChecked = ref(false);
onMounted(() => {
  try {
    const ctx = document.createElement("canvas").getContext("2d");
    const width = (font) => ((ctx.font = font), ctx.measureText("").width);
    fontInstalled.value = width('32px "Segoe MDL2 Assets", monospace') !== width("32px monospace");
  } catch {}
  fontChecked.value = true;
});

async function copy(code, name) {
  try {
    await navigator.clipboard.writeText(`&#x${code};`);
    toast.show(`Copied ${name} (&#x${code};)`);
    track("copy_code", { icon: name, platform: "segoe_mdl2" });
  } catch (err) {
    toast.error(`Couldn't copy: select the code ${code} and copy it instead.`);
  }
}

useSeo({
  fullTitle: "Segoe MDL2 Assets — Windows 10 Glyph List & Codes",
  description: `All ${glyphs.length.toLocaleString("en-US")} Segoe MDL2 Assets glyphs with names and Unicode codes, searchable. How to use the Windows 10 icon font in WinUI and UWP XAML, and how it relates to Segoe Fluent Icons.`,
  path: "/segoe-mdl2-assets",
});
useAdsense();
</script>

<style scoped>
.glyphs th {
  padding: 0.5rem 1rem;
  font-weight: 500;
}
.glyphs td {
  padding: 0.375rem 1rem;
}
.glyphs tbody tr {
  border-top-width: 1px;
}
:global(.dark) .glyphs tbody tr {
  border-color: rgb(55 65 81);
}
.glyphs td:last-child {
  text-align: right;
  white-space: nowrap;
}
.glyphs a {
  color: rgb(37 99 235);
}
.glyphs a:hover {
  text-decoration: underline;
}
:global(.dark) .glyphs a {
  color: rgb(96 165 250);
}
.glyphs button {
  font-size: 0.75rem;
  border-radius: 0.375rem;
  border-width: 1px;
  padding: 0.25rem 0.5rem;
}
.glyphs button:hover {
  background: rgb(243 244 246);
}
:global(.dark) .glyphs button {
  border-color: rgb(55 65 81);
}
:global(.dark) .glyphs button:hover {
  background: rgb(31 41 55);
}
.mdl2-glyph {
  font-family: "Segoe MDL2 Assets";
  font-size: 1.25rem;
}
</style>
