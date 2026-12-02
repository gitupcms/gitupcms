# Starter templates

These rules apply to every starter in `cms/apps/`. Each starter's own README covers only what is specific to it.

## Location / Geo-Pages

One page per area the business serves (`/locations/` plus `/locations/<slug>/`), each targeting
"service + place" searches. Not every business wants them, so site setup asks: **Location pages
(Geo-Pages)**, a checkbox next to the languages, off by default. It is shown only for starters that have
`src/content/locations/`. That folder is the switch:
- **Off:** setup deletes `src/content/locations/`. The location routes build no pages, and the footer
  column and the "Where we offer" lists do not render.
- **On:** the sample location pages stay. With the Google Maps setup and AI, they are rewritten for the
  business: places near its address, each with its own text.

To add it to a starter (the business starter is the reference), read `.opencode/skills/geo-pages/SKILL.md`
first, then:
- `src/content/locations/<locale>/<slug>.md` in `content.config.ts`: `title` (service + place),
  `description`, `place`, `tldr`, `order`, `faqs` (questions name the place). The body holds the
  place-specific part: why this place, directions from landmarks, local organisations. A translation keeps
  the same file name. Sample pages in every language the starter has, each unique.
- `src/pages/[...locale]/locations/index.astro` (only for languages that have locations) and `[slug].astro`:
  TLDR at the top, the body, "Services we offer in {place}" links, FAQ, contact call next to reviews.
- Service pages list "Where we offer {service}"; the footer gets a "Service areas" column. Links use
  keyword anchor text ("Consulting in Riverside"). Labels come from `site/<locale>.json` (`locations`).
- Schema (JSON-LD only, no custom JavaScript): `ItemList` on the index; `Service` with `areaServed` and
  `FAQPage` on each place page; the breadcrumb adds `BreadcrumbList`.
- The site must build when `src/content/locations/` is missing.

Every page needs its own text: never copy a page and swap the place name, search engines treat those as
doorway pages. The AI Editor follows the same rule when it writes or edits location pages.

**Turn off later:** delete `src/content/locations/`. **Turn on later:** add Markdown files there (or ask
the AI Editor for a location page).

| Starter | Geo-Pages |
| --- | --- |
| astro-tailwind-business-starter | Yes |
| dental-clinic-starter | Not yet |
| startup-template | Not yet |
| repair-services-starter | Not yet |
