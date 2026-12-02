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

## Service areas (location pages) — design, not built yet

Some businesses win local search with one page per place they serve (a `/locations/` index plus
`/locations/<place>/` pages, like a plumber listing every district). Others serve one place or do not want
location pages. The template must work both ways, so it is a choice made when the site is created.

**Setup question** (asked next to the languages): "Do you want pages per city, district or state?"
- **No** (default): nothing location-related is added. No `locations` collection content, no
  `/locations/` routes, no menu item, no footer list, no sitemap entries, no `Place`/`areaServed` schema.
- **Yes**: asks the area level (`city`, `district` or `state`) and the list of places. The setup then
  writes one file per place and per language, adds the menu item and the footer list, and turns the routes on.

**What "Yes" adds** (all optional pieces switch together on one flag, `serviceAreas` in
`.gitupcms/template.json`, default `false`):
- `src/content/locations/<locale>/<slug>.md`: one page per place (title, short intro, body, image,
  optional list of services offered there). A translation keeps the same file name, like `posts`.
- `src/pages/[...locale]/locations/index.astro` and `[slug].astro`: the index lists every place, a place
  page links to the services and back to the index.
- Menu and footer entries pointing at `/locations/`.
- Schema (JSON-LD, no custom JavaScript): the index writes an `ItemList` of places, a place page writes the
  business (`LocalBusiness`) with `areaServed` set to that place, and the breadcrumb middleware adds its
  `BreadcrumbList`.
- Each place page needs its own text. Do not publish near-identical pages that only swap the place name:
  search engines treat them as doorway pages. The setup should ask for a real sentence or two per place
  (local landmarks, response time, anything true) before it creates the page.

**Turning it off later:** set `serviceAreas` to `false` and delete `src/content/locations/`. The routes, the
menu and footer entries and the schema disappear with the flag. Turning it on later adds the same files.

**Not built yet:** the `serviceAreas` flag, the collection, the pages, and the setup question do not exist
in the template or the setup flow. This section is the agreed design; building it needs changes in the
template, the site-creation steps and the AI Editor rules.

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
