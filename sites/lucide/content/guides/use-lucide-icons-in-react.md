---
title: "How to use Lucide icons in React and Next.js"
seoTitle: "Lucide React: How to Use Lucide Icons in React & Next.js"
description: Install lucide-react, import icons by name, set size, color and stroke width, apply defaults with LucideProvider, and load icons by name with DynamicIcon.
date: 2026-10-26
updated: 2026-12-16
order: 1
---

`lucide-react` is Lucide's official React package: every icon is a React component that renders an inline SVG. For shadcn/ui projects using Lucide, it's already installed: the `iconLibrary` setting in `components.json` says `"lucide"`. shadcn/ui also supports other icon libraries (Tabler, Hugeicons, Phosphor and Remix Icon as of shadcn 4.24), so check that setting before you assume Lucide is there.

The examples here use `lucide-react` 1.x (checked with 1.61.0). Version 1 removed the brand icons, such as `Github`, `Figma` and `Slack`; if you're upgrading from 0.x, see Lucide's [migration guide](https://lucide.dev/guide/react/migration).

## Install and import

```bash
npm install lucide-react
```

Import each icon by its component name. Names are the icon name in PascalCase: `house` is `House`, `arrow-left` is `ArrowLeft`, `circle-check` is `CircleCheck`. Every icon page on this site shows the exact name.

```jsx
import { House, Search, Settings } from "lucide-react";

export function Toolbar() {
  return (
    <nav>
      <House />
      <Search />
      <Settings />
    </nav>
  );
}
```

<!-- icon-links: house, search, settings -->

Named imports are tree-shaken by Vite, Next.js and other modern bundlers, so only the icons you import end up in your bundle.

Each icon is also exported as `HouseIcon` and `LucideHouse`, which helps when a name clashes with one of your own components (an `Image` icon next to Next.js's `Image`, for example).

## Example: a search form in Next.js

A component that uses the [Search](/icon/search/) icon. Save it as `components/search-form.tsx` and render `<SearchForm />` from any page, for example `app/page.tsx`. The form submits to `/search?q=…`, so point `action` at your own search page.

<!-- copy: components/search-form.tsx -->
```tsx
import { Search } from "lucide-react";

export function SearchForm() {
  return (
    <form action="/search" role="search">
      <label htmlFor="q">Search</label>
      <input id="q" name="q" type="search" />
      <button type="submit">
        <Search size={16} />
        Search
      </button>
    </form>
  );
}
```

The icon is decorative here (Lucide adds `aria-hidden="true"`), and the visible "Search" text names the button. It works as a server component, since it needs no state or event handlers.

### With shadcn/ui's Button

In a shadcn/ui project using Lucide, put the icon inside the generated `Button`. Give the icon `data-icon="inline-start"` (or `inline-end`) so the button adjusts its padding. The Base UI styles, the default for new projects since July 2026, use that attribute; the Radix styles space icons on their own and ignore it. An icon-only button needs `size="icon"` and an `aria-label`. For navigation, style a real link with `buttonVariants` rather than wrapping it in a `Button`, as shadcn/ui's Button docs recommend.

<!-- copy: Toolbar.tsx -->
```tsx
import Link from "next/link";
import { Search, Settings } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";

export function Toolbar() {
  return (
    <div className="flex gap-2">
      <Button type="submit" form="search">
        <Search data-icon="inline-start" />
        Search
      </Button>
      <Button type="button" size="icon" aria-label="Open settings">
        <Settings />
      </Button>
      <Link href="/settings" className={buttonVariants({ variant: "outline" })}>
        Settings
      </Link>
    </div>
  );
}
```

This is markup to adapt: wire the icon-only button's `onClick` to your own settings panel, and point the search button's `form` at your form's `id`. The icons are [Search](/icon/search/) and [Settings](/icon/settings/).

## Size, color and stroke width

Icons take a few props on top of the usual SVG attributes:

```jsx
<House size={32} color="#e11d48" strokeWidth={1.5} />
```

- `size`: width and height in pixels (default 24).
- `color`: the stroke color (default `currentColor`, so icons follow the text color).
- `strokeWidth`: the line thickness (default 2).
- `absoluteStrokeWidth`: keeps the stroke the same number of pixels at any size, instead of scaling with the icon.

Because icons use `currentColor`, the simplest way to color them is with your text classes, for example `<House className="text-rose-600" />` in Tailwind.

## Defaults for every icon

To change the default size or stroke for a whole app or section, wrap it in `LucideProvider`:

```jsx
import { LucideProvider } from "lucide-react";

export default function App({ children }) {
  return (
    <LucideProvider size={20} strokeWidth={1.75}>
      {children}
    </LucideProvider>
  );
}
```

Props on an individual icon still win over the provider's.

## Icons chosen at run time

When the icon comes from data (a CMS or a database field), use `DynamicIcon`, which loads icons by their kebab-case name:

```jsx
import { DynamicIcon } from "lucide-react/dynamic";

<DynamicIcon name="house" size={24} />
```

Each icon is loaded as its own chunk the first time it's shown, so prefer static imports whenever you know the icon at build time.

## Accessibility

Lucide icons are decorative by default (`aria-hidden="true"`). When an icon carries meaning on its own, such as an icon-only button, give the button a label:

```jsx
<button aria-label="Search">
  <Search />
</button>
```

<!-- flag:guideAnswers -->
## An icon name from a tutorial isn't found

Lucide renames icons now and then to keep names consistent: `home` became `house`, and `edit-2` became `pen`. `lucide-react` still exports the old names as aliases (`Home`, `Edit2`), so older code keeps working, but new code should use the current name. If a name from a tutorial or an AI answer gives "has no exported member", check that your installed `lucide-react` is recent enough to have the icon, then search the name here: search matches old names too, and each icon page lists them under "Old names" next to the current import.

<!-- /flag -->
## Finding the right icon

Search on [the homepage](/) matches names, Lucide's tags and old names: "home" finds House, and "trash" finds every delete icon. Each icon page has its React import ready to copy, along with Vue, Svelte, Angular and plain HTML.
<!-- flag:guideIconLinks -->

To browse instead of search, start from a [category](/category/), such as [Coding & development](/category/coding-and-development/).
<!-- /flag -->
