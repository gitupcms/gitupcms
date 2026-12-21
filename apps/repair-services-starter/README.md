# Repair Services Starter

A plumbing, heating and electrical repair company template for Gitupcms, modelled on the design
language of a large London maintenance firm: a dark navy header, pill-shaped calls to action, a
full-bleed photo hero, a service grid, trustpilot-style reviews, statistics, a borough search band,
an offer banner, a news slider and a multi-column footer.

It uses Astro, Tailwind CSS v4, bejamas/ui and the Gitupcms content wiring.

## Pages

| URL | File |
| --- | --- |
| `/` | `src/pages/[...locale]/index.astro` |
| `/services/` | `src/pages/[...locale]/services/index.astro` |
| `/services/<slug>/` | `src/pages/[...locale]/services/[slug].astro` |
| `/blog/` | `src/pages/[...locale]/blog/index.astro` |
| `/blog/<slug>/` | `src/pages/[...locale]/blog/[slug].astro` |
| `/about/` | `src/pages/[...locale]/about.astro` |
| `/contact/` | `src/pages/[...locale]/contact.astro` |
| `/404` | `src/pages/404.astro` |

## Languages

The template ships 8 languages: `en, de, fr, es, pt, it, tr, ar` (the admin panel's seven plus Arabic).
`i18n.locales` in `astro.config.mjs` lists them, and every language has `src/content/site/<locale>.json`,
`src/content/menus/<locale>.json` and a folder in each collection. Pages live under
`src/pages/[...locale]/`: the default language is served at `/`, the others at `/<locale>/`.
`<Hreflang>` and `<LanguageSwitcher>` read `i18n`, so they follow Configure site → Languages with no
list to keep in sync. Arabic pages are right-to-left.

The non-English content is machine-translated as a starting point. Review the languages the client
actually picks — setup keeps only those and deletes the rest.

Adding a language: copy `src/content/*/en/` into the new locale folder, copy `site/en.json` and
`menus/en.json`, add the code to `i18n.locales`, and add it to `dir()` in `src/lib/i18n.ts` when the
script is right-to-left.

## Content

| Collection | Files | What it holds |
| --- | --- | --- |
| `site` | `src/content/site/<locale>.json` | Every text of the home page, service index, about, contact, footer and 404 |
| `settings` | `src/content/settings/site.json` | Company name, tagline, phone, email, address, WhatsApp, rating and socials |
| `services` | `src/content/services/<locale>/<slug>.md` | Service pages (heating, plumbing, electrics, drains, …) |
| `posts` | `src/content/posts/<locale>/<slug>.md` | Blog posts |
| `menus` | `src/content/menus/<locale>.json` | Header and footer menus (Menus screen) |

Images live in `src/assets/site-images/repair/` and are rendered through `SiteImage.astro`.
The Figtree font files are in `public/font/`; nothing is fetched from a CDN.

> The photographs are placeholders taken from the reference design for visual parity, and some still
> show that company's branding on vans and uniforms. Replace them with licensed photography for the
> client before publishing.

The accreditation names in the statistics and footer rows (NICEIC, Gas Safe, CHAS, NFRC, FMB) are set
in `site/en.json` as text, not as logos: keep only the ones the client actually holds.

## Design tokens

`src/styles/globals.css` holds the palette and the two layout helpers:

- `--color-navy: #091842`, `--color-navy-deep: #071843`, `--color-indigo: #28348a`,
  `--color-brand: #ed1b2f`, `--color-mist: #edf0f7`, `--color-mist-deep: #e9edf3`,
  `--color-ink: #212529`, `--color-muted: #656d85`, `--color-trust: #00b67a`
- `.shell` — the page container (max 1550px, fluid gutters)
- `src/components/site/Prose.astro` — Tailwind classes for Markdown bodies (`services`, `posts`, `locations`)

## Mega menus

The header opens a full-width panel under each of the seven navigation items, with the copy and
links in `site/<locale>.json` under `mega`:

| Panel | File | Data |
| --- | --- | --- |
| Emergency Repairs | `components/site/mega/EmergencyMega.astro` | `mega.emergency` |
| Repairs & Installations | `components/site/mega/RepairsMega.astro` | `mega.repairs` |
| Renovations | `components/site/mega/RenovationsMega.astro` | `mega.renovations` |
| Landlords | `components/site/mega/ServicesMega.astro` | `mega.landlords` |
| Commercial | `components/site/mega/ServicesMega.astro` | `mega.commercial` |
| About us | `components/site/mega/AboutMega.astro` | `mega.about` |
| All Trades | `components/site/mega/AllTradesMega.astro` | `mega.allTrades` |

`Repairs & Installations` is two levels: each core service carries its own sub-panel and photo,
placed over the two right-hand columns. Both live inside the row, so moving the pointer from the
row into them keeps the row hovered and the selection holds. The `:has()` rules that swap the
panels are generated in `RepairsMega.astro`.

The panel opens on hover and on keyboard focus (`group-hover` / `group-focus-within` on the `<li>`),
so it works without a script. Which panel an item renders is `type` in `menus/<locale>.json`
(`emergency`, `repairs`, `renovations`, `landlords`, `commercial`, `about`, `allTrades`).

## Location / Geo pages

`src/content/locations/<locale>/<slug>.md` is the switch for the service-area pages. Setup asks
**Location pages (Geo-Pages)** only for templates that have this folder (`geoPages` in
`listTemplates()`); off deletes it and the routes build nothing.

| Path | What it does |
| --- | --- |
| `src/content/locations/<locale>/*.md` | One page per place: `title` (service + place), `description`, `place`, `tldr`, `order`, `faqs`; the body holds the place-specific text |
| `src/pages/[...locale]/locations/index.astro` | `/locations/` — only built for locales that have places; `ItemList` JSON-LD |
| `src/pages/[...locale]/locations/[slug].astro` | `/locations/<slug>/` — `Service` + `areaServed` + `FAQPage` JSON-LD |
| `src/components/site/SiteFooter.astro` | "Service areas" column, rendered only when places exist |
| `src/pages/[...locale]/services/[slug].astro` | "Where we offer {service}" links, rendered only when places exist |
| `src/content/site/<locale>.json` → `locations` | `badge`, `title`, `intro`, `areas`, `servicesIn`, `whereWeOffer`, `faq`, `directions`, `all`; `{place}` / `{service}` placeholders |

Rules, from the geo-pages skill:

- 8–15 pages for places you actually serve, not one per postcode. Every page needs its own text —
  landmarks, directions from a real junction, local organisations — never the same page with the
  place name swapped.
- Link service → place and place → service with keyword anchors ("Heating in Southwark"), in the body,
  not only in the footer.
- The sample pages here are written for London boroughs; replace them with the client's real area.

## Search

The magnifier in the header opens a search box and submits to `/search/?q=…`. The page filters a
static index built at build time from the `services` and `posts` collections — no search service, no
network call, and it keeps working in the CMS preview. The filter lives in
`src/ui/search/Search.astro` (a Bejamas-style UI component), the index is assembled in
`src/pages/[...locale]/search.astro`.

**The search results page is always `noindex`.** A results page is a thin, duplicate view of pages
that are already indexed, so it must never compete with them in Google:

- `src/content/page-settings.json` holds `"/[...locale]/search": { "seo": { "noindex": true }, "search": { "exclude": true } }`.
  `PageSeo` writes `<meta name="robots" content="noindex">` and `data-pagefind-ignore` from it, and
  `sitemap-filter.mjs` drops the route from the sitemap.
- Keep those two keys when you rename the route, and never remove the `noindex`.

To search another collection, add its entries to the `items` array in `search.astro`.

## JavaScript

Scripts are limited to the Bejamas UI components in `src/ui/**` (for example the carousel arrows),
the JSON-LD blocks and the edit loader (`GitupcmsEdit`). Nothing else ships, so the pages render and read correctly
in the CMS editing copy and the instant preview:

- **Anything that opens on click and closes on an outside click is a bejamas component**, never a
  hand-rolled toggle and never `<details>` at the root: `Popover` for the header search box and the
  mobile menu, `DropdownMenu` for menus of actions, `Dialog`/`Drawer` for modal panels. They own
  outside-click, Escape, focus return and ARIA state (`@data-slot/popover`, `@data-slot/dialog`, …).
  The header search and the mobile menu are `Popover`s in `SiteHeader.astro` — keep them that way.
- Disclosure groups *inside* a panel (the `details` accordion in the mobile menu) are fine: they are
  not dismissed by an outside click, and the bejamas components do the same.
- Form controls come from `@/ui` — `Input`, `Textarea`, `Select`, `Field`/`FieldLabel`, and `Button`
  for anything that submits. No hand-written `<input>`, `<textarea>` or `<button>` in a page or site
  component; a named `Select` writes a hidden input so it submits with the form. Check with:

  ```sh
  grep -rn "<input\|<textarea\|<button" src/components src/pages | grep -v ld+json
  ```

  Links that only *look* like buttons stay `<a>` (or `Button as="a"`), which is fine for navigation.
- Desktop dropdowns open on hover and on keyboard focus (`group-hover` / `group-focus-within`).
- Carousels are CSS scroll-snap rails; the arrows call `scrollBy` on the rail.

Check before shipping a change:

```sh
grep -rn "<script" src | grep -v "ld+json\|src/ui/" | grep -v GitupcmsEdit
```

## Comments

Blog posts end with `<GitupcmsComments />` (`src/components/GitupcmsComments.astro`). In the template it is an
empty placeholder. When Gitupcms creates a site from this template it replaces the file with the Gitupcms comments
widget (with that site's own key) and switches the Comments plugin on. Keep the file name and the tag.

## Structured data (schema.org)

Every page that needs JSON-LD ships it; keep it when you edit or add pages.

- Breadcrumbs: any `<nav aria-label="Breadcrumb">` gets a `BreadcrumbList` automatically (the SEO middleware in
  `src/components/gitupcms/seo.mjs`), unless the page writes its own.
- Blog post: `BlogPosting` (`blog/[slug].astro`). Service: `Service` (`services/[slug].astro`). Services list: `ItemList` of `Service`.
- Write JSON-LD with `ldJson()` and `imageUrl()` from `src/lib/schema.ts`, with only facts the site has.
- Set `site` in `astro.config.mjs` to the real domain: the schema URLs are built from it.

## Contact form

`ContactSection.astro` posts to `action="#"`, a placeholder. Point it at the client's form handler
(or a Cloudflare Function) before publishing.

## Commands

```sh
pnpm install
pnpm dev
pnpm build
pnpm check
```
