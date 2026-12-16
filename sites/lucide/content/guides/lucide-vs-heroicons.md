---
title: "Lucide vs Heroicons: which icon set should you use?"
seoTitle: "Lucide vs Heroicons: Icon Sets Compared (2026)"
description: Lucide and Heroicons compared on size, styles, frameworks, license and look, with a quick way to decide and how to switch from one to the other.
date: 2026-10-26
updated: 2026-12-16
order: 3
---

Lucide and Heroicons are two of the most popular open-source icon sets for web apps, and both pair well with Tailwind CSS. They suit different projects.

## At a glance

| | Lucide | Heroicons |
| --- | --- | --- |
| Icons | 1,900+ | 324 |
| Styles | One: 2 px outline (stroke width adjustable) | Four: outline (24 px), solid (24 px), mini (20 px), micro (16 px) |
| Made by | Lucide contributors (a fork of Feather) | Tailwind Labs |
| License | ISC (some icons MIT, from Feather) | MIT |
| Official packages | React, Vue, Svelte, Angular, Solid, React Native, Astro, vanilla JS, icon font | React, Vue |
| Default in | shadcn/ui | Tailwind UI / Catalyst |

## Choose Lucide when

- You need breadth: product UIs quickly run out of Heroicons' 324 icons, while Lucide has icons for charts, files, developer tools, devices, weather and much more.
- You use Svelte, Angular, Solid or React Native, or want an icon font.
- You want to tune the stroke width to match your typography.
- Your project uses shadcn/ui, which already installs `lucide-react`.

## Choose Heroicons when

- You want solid (filled) icons, or icons drawn specifically for 20 px and 16 px.
- A smaller, very consistent set covers what you need.
- You're building with Tailwind UI or Catalyst components.

## Switching from Heroicons to Lucide

Most Heroicons have a close Lucide counterpart, though the names differ. These are the common ones, checked against `@heroicons/react` 2.2 and `lucide-react` 1.61:

| Purpose | Heroicons v2 React export | Suggested Lucide export | Preview |
| --- | --- | --- | --- |
| Home | `HomeIcon` | `House` | [house](/icon/house/) (rounded door) |
| Search | `MagnifyingGlassIcon` | `Search` | [search](/icon/search/) |
| Settings | `Cog6ToothIcon` | `Settings` | [settings](/icon/settings/) |
| Close | `XMarkIcon` | `X` | [x](/icon/x/) |
| Delete | `TrashIcon` | `Trash` | [trash](/icon/trash/) |
| Menu | `Bars3Icon` | `Menu` | [menu](/icon/menu/) |
| Back | `ArrowLeftIcon` | `ArrowLeft` | [arrow-left](/icon/arrow-left/) |
| Add | `PlusIcon` | `Plus` | [plus](/icon/plus/) |

They're functional counterparts drawn in each set's own style, not identical shapes. The biggest visible difference is weight: Heroicons' 24 px outline icons use a 1.5 px stroke and Lucide's use 2 px, so set `strokeWidth={1.5}` on Lucide icons if they sit next to Heroicons or your design was drawn for them. For any other icon, search for the Heroicons name here: Lucide's tags often match it.

Then swap the imports one screen at a time. Heroicons import from a path for each size and style; Lucide imports everything from one package:

<!-- copy: Before (Heroicons) -->
```jsx
import { MagnifyingGlassIcon, XMarkIcon } from "@heroicons/react/24/outline";

<button type="button" aria-label="Search">
  <MagnifyingGlassIcon className="size-6" />
</button>
<button type="button" aria-label="Close">
  <XMarkIcon className="size-6" />
</button>
```

<!-- copy: After (Lucide) -->
```jsx
import { Search, X } from "lucide-react";

<button type="button" aria-label="Search">
  <Search className="size-6" strokeWidth={1.5} />
</button>
<button type="button" aria-label="Close">
  <X className="size-6" strokeWidth={1.5} />
</button>
```

Both sets render inline SVG, mark icons `aria-hidden="true"` and accept `className`, so sizing classes such as Tailwind's `size-6` and text colors carry over. The `aria-label` on each icon-only button stays as it is.

## Can you mix them?

You can, but icons from different sets look subtly different side by side (stroke weight, corner radius, proportions). If you need a solid style for a few states, such as a filled heart for "favorited", consider filling a Lucide icon with `fill="currentColor"` before adding a second set.
