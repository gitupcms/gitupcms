# Startup Template

A code-first startup marketing template for Gitupcms. It uses Astro, Tailwind CSS v4, bejamas/ui
and the Gitupcms content wiring.

The template is English-only by default. Add a locale to `i18n` in `astro.config.mjs` and a matching
`src/content/site/<locale>.json` when a project needs translations.

## Content

| Collection | Files | What it holds |
| --- | --- | --- |
| `site` | `src/content/site/<locale>.json` | Hero, sections, navigation menus, testimonials, pricing, FAQ, footer and page labels |
| `settings` | `src/content/settings/site.json` | Company name, phone, email, address and socials |
| `features` | `src/content/features/<locale>/<slug>.md` | Feature pages |
| `agents` | `src/content/agents/<locale>/<slug>.md` | Agent and MCP pages |
| `audiences` | `src/content/audiences/<locale>/<slug>.md` | Use-case pages |
| `frameworks` | `src/content/frameworks/<locale>/<slug>.md` | Framework guides |
| `comparisons` | `src/content/comparisons/<locale>/<slug>.md` | Comparison pages |
| `docs` | `src/content/docs/<locale>/<slug>.md` | Documentation |
| `glossary` | `src/content/glossary/<locale>/<slug>.md` | Glossary entries |
| `prompts` | `src/content/prompts/<locale>/<slug>.md` | Prompt library |
| `tools` | `src/content/tools/<locale>/<slug>.md` | Small utilities |
| `changelog` | `src/content/changelog/<locale>/<slug>.md` | Release notes |
| `posts` | `src/content/posts/<locale>/<slug>.md` | Blog posts |

Images live in `src/assets/site-images/` and are rendered through `SiteImage.astro`. Brand icons come
from `astro-icon` and the Simple Icons set.

## Comments

Blog posts end with `<GitupcmsComments />` (`src/components/GitupcmsComments.astro`). In the template it is an empty
placeholder. When Gitupcms creates a site from this template it replaces the file with the Gitupcms comments widget
(with that site's own key) and switches the Comments plugin on. Keep the file name and the `<GitupcmsComments />` tag.
A template update never overwrites this file.

## Structured data (schema.org)

Every page that needs JSON-LD ships it; keep it when you edit or add pages.

- Breadcrumbs: any `<nav aria-label="Breadcrumb">` gets a `BreadcrumbList` automatically (the SEO middleware in
  `src/components/gitupcms/seo.mjs`), unless the page writes its own.
- Blog post: `BlogPosting` (`blog/[slug].astro`).
- Write JSON-LD with `ldJson()` and `imageUrl()` from `src/lib/schema.ts`, with only facts the site has (no invented ratings or prices).
- Set `site` in `astro.config.mjs` to the real domain: the schema URLs are built from it.

## Commands

```sh
pnpm install
pnpm dev
pnpm build
pnpm check
```
