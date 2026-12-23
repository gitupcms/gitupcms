---
name: pagespeed
description: Fix PageSpeed Insights / Lighthouse findings (speed, LCP, network dependency tree, images, unused CSS, contrast, accessible names) in an Astro site's source. Use when a request names a PageSpeed insight or asks to make the site faster or more accessible.
---

# PageSpeed

Fix the cause in the source, for the reported element or file only. The page must look and behave the same afterwards, except for what the finding is about.

## How to work

1. Read the finding: its title, value and affected resources (a CSS selector, a file URL, or the request chain).
2. Find the file that renders it. A selector's classes and nearby text name the component; a component used on every page is in the layout, header or footer. Ask for the file before you edit it; never guess its content.
3. Make the smallest edit that removes the cause.
4. Check the edit against the other rules here: a fix must not cause a new finding, slow down the build or break a control.
5. Say in the summary what changed, and anything that must be done outside the editable files.

What you may change: files under `src/`, and html/js/json files under `public/`. `astro.config.*`, `package.json` and `public/_headers` are not editable here. When the real fix is there, make no edit that pretends to fix it: name the file and the exact line to add in the summary.

## Network dependency tree

The chain lists files the browser only discovers after another file. Take scripts out of the chain with the recipe below, not with a preload; fonts are the ones to preload.

The finding passes only when no high-priority file but the page itself is left, so handle **every** file listed: a preloaded font and a low-priority script no longer count.

- **Script of a control (menu, popover, select, tabs):** keep it loading with the page, but as one self-contained file with low priority. The control works on the first tap and the chain is gone. Two edits per component, no config change:
  1. Move the whole body of the component's `<script>` (imports included) unchanged to a new file next to it, `popover.client.ts`.
  2. Put this in its place (a normal Astro script, not `is:inline`; Astro inlines it once per page):
     ```astro
     <script>
       import url from "./popover.client.ts?worker&url";
       document.head.append(Object.assign(document.createElement("script"), { type: "module", src: url, fetchPriority: "low" }));
     </script>
     ```
  Don't import that address in the frontmatter: the file is then missing from the build. Don't use `import()` or wait for a tap: the first tap is lost.
- **Font of the first view:** `<link rel="preload" href="/font/name.woff2" as="font" type="font/woff2" crossorigin />` in the layout's `<head>`, with the exact address from the `@font-face`. Preload each listed font file (Turkish and other Latin languages use `latin` and `latin-ext` together), not the ones the page doesn't load.
- A script that no visible control needs (cookie banner, chat, map, analytics) must not load with the page. Remove it if CSS or `<details>` can do the job; otherwise load it on the first interaction (`pointerdown`, `keydown`, `touchstart`, `scroll`). A banner that waits for a scroll must also show when the page opens already scrolled.
- A control people can use right away (menu, popover, select, search) must keep working on the very first tap: never load its script only on the click it has to answer. What the script sets at start (a hidden input's value, an open tab) must already be in the HTML, or a form is sent without it.
- Astro inlines a small `<script>` only when it imports nothing. One `import` turns it into a separate file, and that file's imports become the next links in the chain.
- Only a script that itself uses `import()` needs `vite: { worker: { format: "es" } }` in `astro.config` for the `?worker&url` recipe; leave that one and say so.
- Fonts: self-hosted `woff2`, `font-display: swap`, and a `preload` only for files used by the text in the first view. No `@import` of a font or stylesheet from another domain.
- `preconnect` only to an origin used in the first view, at most two.

## LCP

Find the LCP element first. The breakdown says which part is slow.

- **An image:** it is in the HTML as `<img>` (not a CSS background, not added by a script), with `loading="eager"` and `fetchpriority="high"`. Only that one image gets them. Never `loading="lazy"` above the fold.
- **Text:** the whole delay is "Element render delay": parsing, styles and layout.
  - Long sections below the first view: `[content-visibility:auto] [contain-intrinsic-size:auto_900px]` with a height close to the real one. Never on the first view, the header, or a section with a sticky or overflowing child.
  - No entrance animation or `opacity: 0` on the LCP element.
- **A small logo in the header** that paints a frame after the text: import it with `?inline` as a data URI. Only for files under about 4 KB; a large one bloats the HTML.

## Images

- Use Astro's `<Image>` or `<Picture>` for files in `src/`, with `width`, `height`, `widths` and `sizes`.
- `sizes` is the width the image is really shown at, for each breakpoint. Work it out from the classes around it: screen width minus the paddings, divided by the columns. In a range where the image grows, use `calc()`, not one fixed number that is too small at the top of the range. On a phone that is usually `calc(100vw - 2rem)`, not `100vw`: the smaller value picks a smaller file.
- Never buy bytes with blur: phones show 2-3 pixels per CSS pixel, so `widths` goes up to at least twice the largest shown width, and quality never goes below the numbers here. Correct `sizes` first, then the recipe below.
- **"Increasing the image compression factor" / image delivery on a WebP or JPEG:** Lighthouse reports a file above about 0.17 bytes per pixel (width × height ÷ 6: a 600 × 450 picture should be under 45 KB). Give the `<Image>` that shows it `format="avif"` and `quality={50}`. Quality numbers differ between formats: AVIF 50 looks like WebP 50-58 at about a quarter fewer bytes, while AVIF at the old WebP number saves almost nothing. Don't go below 50 for AVIF or 60 for WebP.
- Never change the default format or quality of an image component the whole site uses to fix one or two pictures: every image is encoded again and AVIF makes the build many times longer. Pass the new values only in the component that shows the reported image (a card grid, a hero).
- For a new image: AVIF first, WebP as the fallback. About 480, 720 and 960 px cover a card or an article cover.
- Files in `public/` are served as they are. If the image can live in `src/assets/`, use it from there; otherwise say in the summary that it needs resizing.
- Everything below the first view: `loading="lazy"` and `decoding="async"`.
- Fixed file names with a long cache (`/_headers`: `Cache-Control: public, max-age=31536000`) need a new name when the image changes.

## CSS

- `build.inlineStylesheets: "always"` puts the whole site's CSS in every page. It avoids a blocking request and is usually faster than an external file; don't switch it off without measuring.
- Unused CSS then comes from styles of components that aren't on the page. Remove dead rules and unused imports from `src/styles/`; don't delete a rule because one page doesn't use it.
- A purge step (dropping rules whose classes the page never mentions) is a project change, not an editor fix. It must keep `:root`, `@keyframes`, `@property`, `@font-face`, selectors without a class, and classes inside `:is()` / `:where()`; read class names from the page's scripts too; and fall back to the full CSS on any error.
- Write class names whole. A name glued together (`"text-" + color`) is invisible to Tailwind and to a purge.

## Accessibility

- **Contrast:** at least 4.5:1 for text, 3:1 for text from 24 px (or 18.66 px bold). The finding gives both colours, the ratio and the wanted one. Colours are usually tokens in `src/styles/` (`--color-brand`), so read that file first instead of opening every component. When several reported elements share one token, change the token, once, by the smallest step that passes (same hue, a little darker or lighter), and check its other uses and dark mode. For a single element, change its class. Watch opacity (`text-foreground/60`): it lowers contrast.
- **Visible label and accessible name don't match:** the accessible name must contain the visible text, in the same order. When the element has real text, remove the `aria-label`. When its content is a logo, an SVG or anything `aria-hidden`, removing it alone leaves the link without a name, which is worse: move the name to the graphic (`<svg role="img" aria-label="Brand name">`, no `aria-hidden`) and drop it from the link.
- **No accessible name:** an icon-only link or button gets an `aria-label` in the page's language, and its icon `aria-hidden="true"`.
- **Headings** go down one level at a time. Change the tag and keep the classes.
- **Touch targets** are at least 24 × 24 px, or have that much space around them.

## Judging the result

- "Unscored" (grey) items such as DOM size and the LCP breakdown don't change the score. Fix them only when asked or when they explain a slow LCP.
- Scores vary between runs on the same code. Compare the median of 2-3 scans, not one.
- A scan reads the live site: a fix shows only after Publish and the end of the Cloudflare build, a minute or two later. A scan before that measures the old version, so the same findings then don't mean the fix failed.
