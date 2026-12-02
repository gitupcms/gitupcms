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

This starter has them (sample places: Riverside, Northgate). How they work, the setup question and the
rules for every starter: [../README.md](../README.md#location--geo-pages).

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
