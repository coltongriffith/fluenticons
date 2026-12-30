---
title: How to reduce the Material Symbols font file size
description: Free Material Symbols font optimizer. Select the icons and styles your project uses and copy a smaller Google Fonts stylesheet.
date: 2026-12-30
order: 6
---

If your website uses five Material Symbols, you probably don't need to send thousands of icons to every visitor. Google Fonts supports a list of icon names in the stylesheet URL, so your page can load only the symbols it needs.

Google's [official optimization example](https://developers.google.com/fonts/docs/material_symbols#optimize_the_icon_font) uses three icons (home, palette and settings) and reports a font payload of 1.7 KB instead of 295 KB. Those are Google's measurements for that configuration; your download size depends on which icons and variable-font axes you request.

## Start with the icons on your page

A navigation bar might need home, search, menu and settings. List all four names, using the ligature spelling rather than the SVG filename. Remove duplicates and sort the names alphabetically.

```html
<link rel="stylesheet"
  href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined&amp;icon_names=home,menu,search,settings&amp;display=block" />
```

`display=block` avoids briefly showing the raw icon words while the font loads. The list must also include icons that become visible later, such as a menu toggle, a dialog action or a dark-mode switch.

<!-- icon-links (Icons used in this example): home, menu, search, settings -->

## Generate a stylesheet URL from your list

For a small project, you can use the JavaScript below to build the URL. Change the names and choose `Outlined`, `Rounded` or `Sharp`. It sorts and deduplicates the list, rejects invalid name syntax, and returns the Google Fonts URL. This helper does not determine whether a valid-looking name exists in the selected Material Symbols family; verify the actual icons in your project.

```js
function materialSymbolsURL(input, style = "Outlined") {
  if (!["Outlined", "Rounded", "Sharp"].includes(style)) {
    throw new Error("Choose Outlined, Rounded, or Sharp.");
  }
  const names = [...new Set(input.trim().split(/[\s,]+/).filter(Boolean))].sort();
  if (!names.length || names.some(name => !/^[a-z0-9_]+$/.test(name))) {
    throw new Error("Enter Material Symbols names separated by spaces or commas.");
  }
  const family = "Material+Symbols+" + style;
  return "https://fonts.googleapis.com/css2?family=" + family +
    "&icon_names=" + names.map(encodeURIComponent).join(",") +
    "&display=block";
}

console.log(materialSymbolsURL("settings, home, search, home"));
```

Use [Material Icons search](/) to find the names and check the symbols you actually need. Copy the generated URL into your stylesheet link. Match the font family in your HTML: for Rounded, for example, use `material-symbols-rounded`.

## When you need variable axes

For interactive controls such as a filled favourite icon, preserve the variation your UI needs. Google's documentation gives examples of limiting individual axes instead of requesting their entire ranges.

```html
<link rel="stylesheet"
  href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:FILL@0..1&amp;icon_names=favorite,home,settings&amp;display=block" />
```

```css
.favorite {
  font-variation-settings: "FILL" 0;
}
.favorite.is-selected {
  font-variation-settings: "FILL" 1;
}
```

If you only need a fixed configuration, keep it fixed. See the [Material Symbols axes guide](/guides/material-symbols-fill-weight-grade-optical-size/) for how fill, weight, grade and optical size affect a symbol. Check the exact available axes and supported values in the [Google Fonts guide](https://developers.google.com/fonts/docs/material_symbols).

## Check how much you actually saved

1. In browser developer tools, open Network; enable Disable cache and reload.
2. Filter the requests to Font. Note the size of the Material Symbols font files transferred by the original page.
3. Replace the stylesheet with the subset URL, reload and compare transferred bytes under the same conditions.
4. Test every icon after interacting with menus, dialogs and responsive navigation. An omitted symbol may render as plain text instead of an icon.

If using multiple separate font requests, compare their full total. If your icon list is dynamic or unknown, consider the full font, a suitable bundled icon library or individual SVGs instead. A small subset isn't worth a broken interface.

## Make the icons accessible

Decorative symbols should be hidden from assistive technology, and icon-only controls need a meaningful accessible name.

```html
<button type="button" aria-label="Search">
  <span class="material-symbols-outlined" aria-hidden="true">search</span>
</button>
```

For more on using SVGs, self-hosting, and ordinary CSS, see [Using Material Symbols in HTML and CSS](/guides/use-material-symbols-in-html-and-css/).
