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

The chain lists files the browser only discovers after another file. Remove links from the chain; don't just preload them.

- **Speed score 90 or more and the chain is only fonts and small scripts of controls (menu, popover, select):** change nothing and say so. The finding doesn't move the score, and a late script breaks the control.
- A script that no visible control needs (cookie banner, chat, map, analytics) must not load with the page. Remove it if CSS or `<details>` can do the job; otherwise load it on the first interaction (`pointerdown`, `keydown`, `touchstart`, `scroll`). A banner that waits for a scroll must also show when the page opens already scrolled.
- A control people can use right away (menu, popover, select, search) must keep working on the very first tap. Load its script after the window's `load` event, and earlier on `pointerover` or `focusin`; never only on the click it has to answer. What the script sets at start (a hidden input's value, an open tab) must already be in the HTML, or a form is sent without it.
- If the score is already high and the chain is one small script of a form control, the gain is tiny: prefer the safe version above, or leave it and say why.
- Astro inlines a small `<script>` only when it imports nothing. One `import` turns it into a separate file, and that file's imports become the next links in the chain.
- A script loaded later as its own file: `import url from "./x.ts?worker&url"` leaves only its address in the page, and a small loader adds `<script type="module" src={url}>`. This needs `vite: { worker: { format: "es" } }` in `astro.config`.
- Fonts: self-hosted `woff2`, `font-display: swap`, and a `preload` only for the one file used by the text in the first view. No `@import` of a font or stylesheet from another domain.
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
- Never buy bytes with blur: phones show 2-3 pixels per CSS pixel, so `widths` goes up to at least twice the largest shown width, and `quality` stays at 60 or more (leave a lower one as it is). Correct `sizes` and AVIF first; when those are right already, say so and change nothing.
- Never change the default format or quality of an image component the whole site uses to fix one or two pictures: every image is encoded again and AVIF makes the build many times longer. Pass the new value only where the reported image is used. When the saving is under about 50 KB in total and the quality is already about 60, change nothing and say so.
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
- A scan reads the live site: a fix shows only after Publish and the next deploy.
