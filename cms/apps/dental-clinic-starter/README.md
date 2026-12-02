# Dental Clinic Starter

A dental clinic website template for WuppyCMS, modeled on a modern implantology and smile-design
practice. It uses Astro, Tailwind CSS v4, bejamas/ui and the WuppyCMS content wiring.

## Languages

The template ships 25 languages: `en, de, fr, es, it, pt-br, ja, ko, zh-cn, zh-tw, ar, hi, ru, nl, sv,
da, nb, fi, pl, tr, cs, uk, id, th, vi`. `i18n.locales` in `astro.config.mjs` lists them, and every
language has `src/content/site/<locale>.json`, `src/content/menus/<locale>.json` and a folder in each
collection. Pages live under `src/pages/[...locale]/`: the default language is served at `/`, the
others at `/<locale>/`. `<Hreflang>` and `<LanguageSwitcher>` read `i18n`, so they follow Configure
site → Languages with no list to keep in sync.

The non-English content is machine-translated as a starting point. Review the languages the client
actually picks — setup keeps only those and deletes the rest.

Adding a language: copy `src/content/*/en/` into the new locale folder, copy `site/en.json` and
`menus/en.json`, add the code to `i18n.locales`, and add it to `dir()` in `src/lib/i18n.ts` when the
script is right-to-left.

## Content

| Collection | Files | What it holds |
| --- | --- | --- |
| `site` | `src/content/site/<locale>.json` | Home sections, navigation, appointment form, testimonials, FAQ and page labels |
| `settings` | `src/content/settings/site.json` | Clinic name, phone, email, address, WhatsApp and socials |
| `treatments` | `src/content/treatments/<locale>/<slug>.md` | Treatment pages |
| `doctors` | `src/content/doctors/<locale>/<slug>.md` | Professor and dentist profiles |
| `posts` | `src/content/posts/<locale>/<slug>.md` | Blog posts |

Images live in `src/assets/site-images/` and are rendered through `SiteImage.astro`. Clinic logos and
country flags are in `public/`. Brand icons come from `astro-icon`.

## Comments

Blog posts end with `<GitupcmsComments />` (`src/components/GitupcmsComments.astro`). In the template it is an empty
placeholder. When Gitupcms creates a site from this template it replaces the file with the Gitupcms comments widget
(with that site's own key) and switches the Comments plugin on. Keep the file name and the `<GitupcmsComments />` tag.
A template update never overwrites this file.

## Structured data (schema.org)

Every page that needs JSON-LD ships it; keep it when you edit or add pages.

- Breadcrumbs: any `<nav aria-label="Breadcrumb">` gets a `BreadcrumbList` automatically (the SEO middleware in
  `src/components/wuppy/seo.mjs`), unless the page writes its own.
- Blog post: `BlogPosting` (`blog/[slug].astro`). Treatment: `Service` (`treatments/[slug].astro`). Treatments list: `ItemList` of `Service`.
- Write JSON-LD with `ldJson()` and `imageUrl()` from `src/lib/schema.ts`, with only facts the site has (no invented ratings or prices).
- Set `site` in `astro.config.mjs` to the real domain: the schema URLs are built from it.

## Commands

```sh
pnpm install
pnpm dev
pnpm build
pnpm check
```
