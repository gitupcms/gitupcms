# Dental Clinic Starter

A dental clinic website template for WuppyCMS, modeled on a modern implantology and smile-design
practice. It uses Astro, Tailwind CSS v4, bejamas/ui and the WuppyCMS content wiring.

The template is English-only by default. Add a locale to `i18n` in `astro.config.mjs` and a matching
`src/content/site/<locale>.json` when a project needs translations.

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

## Commands

```sh
pnpm install
pnpm dev
pnpm build
pnpm check
```
