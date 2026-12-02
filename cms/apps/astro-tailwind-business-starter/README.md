# Astro Tailwind Business Starter

A lean multilingual business site for Gitupcms: home, about, services, blog and contact, written in
25 languages (en, de, fr, es, it, pt-br, ja, ko, zh-cn, zh-tw, ar, hi, ru, nl, sv, da, nb, fi, pl, tr,
cs, uk, id, th, vi). Built with Astro, Tailwind CSS v4 and bejamas/ui.

When Gitupcms creates a site from this template it keeps only the languages you pick, removes the
others' content and writes them to `i18n` in `astro.config.mjs`.

## Content

| Collection | Files | What it holds |
| --- | --- | --- |
| `site` | `src/content/site/<locale>.json` | Menu, buttons, home, about, contact and footer texts |
| `settings` | `src/content/settings/site.json` | Company name, phone, email, address (all languages) |
| `services` | `src/content/services/<locale>/<slug>.md` | Service pages |
| `posts` | `src/content/posts/<locale>/<slug>.md` | Blog posts |

A translation keeps the same file name in every locale (`posts/de/welcome.md` translates
`posts/en/welcome.md`). Pages exist in a language when its `site/<locale>.json` exists and
`astro.config.mjs` lists the locale.

## Languages

`i18n` in `astro.config.mjs` decides the languages, the default one and whether it gets a URL prefix
(`/en/`). Pages live under `src/pages/[...locale]/`, so the default language is served at `/` and the
others at `/<locale>/`. The language switcher and hreflang tags come from `src/components/i18n/`
(the Gitupcms language kit) and follow the same config. Arabic pages are right-to-left.

## Location / Geo-Pages

One page per area the business serves (`/locations/` plus `/locations/<slug>/`), each targeting
"service + place" searches. Not every business wants them, so site setup asks: **Location pages
(Geo-Pages)**, a checkbox next to the languages, off by default. The content folder is the switch:
- **Off:** setup deletes `src/content/locations/`. The location routes build no pages, and the footer
  column and the "Where we offer" lists do not render.
- **On:** the sample location pages stay. With the Google Maps setup and AI, they are rewritten for the
  business: places near its address, each with its own text.

What the template has:
- `src/content/locations/<locale>/<slug>.md`: `title` (service + place), `description`, `place`, `tldr`,
  `order`, `faqs` (questions name the place). The body holds the place-specific part: why this place,
  directions from landmarks, local organisations. A translation keeps the same file name.
- `src/pages/[...locale]/locations/index.astro` (only for languages that have locations) and `[slug].astro`:
  TLDR at the top, the body, "Services we offer in {place}" links, FAQ, contact call next to reviews.
- Service pages list "Where we offer {service}"; the footer gets a "Service areas" column. Links use
  keyword anchor text ("Consulting in Riverside").
- Schema (JSON-LD only, no custom JavaScript): `ItemList` on the index; `Service` with `areaServed` and
  `FAQPage` on each place page; the breadcrumb adds `BreadcrumbList`.

Every page needs its own text: never copy a page and swap the place name, search engines treat those as
doorway pages. The AI Editor follows the same rule when it writes or edits location pages.

**Turn off later:** delete `src/content/locations/`. **Turn on later:** add Markdown files there (or ask
the AI Editor for a location page).

## Comments

Blog posts end with `<GitupcmsComments />` (`src/components/GitupcmsComments.astro`). In the template it is an empty
placeholder. When Gitupcms creates a site from this template it replaces the file with the Gitupcms comments widget
(with that site's own key) and switches the Comments plugin on. Keep the file name and the `<GitupcmsComments />` tag.
A template update never overwrites this file.

## Structured data (schema.org)

Every page that needs JSON-LD ships it; keep it when you edit or add pages.

- Breadcrumbs: any `<nav aria-label="Breadcrumb">` gets a `BreadcrumbList` automatically (the SEO middleware in
  `src/components/gitupcms/seo.mjs`), unless the page writes its own.
- Blog post: `BlogPosting` (`PostDetail.astro`). Service: `Service` (`ServiceDetail.astro`). Services list: `ItemList` of `Service`.
- Write JSON-LD with `ldJson()` and `imageUrl()` from `src/lib/schema.ts`, with only facts the site has (no invented ratings or prices).
- Set `site` in `astro.config.mjs` to the real domain: the schema URLs are built from it.

## Commands

```sh
pnpm install
pnpm dev
pnpm build
pnpm check
```
