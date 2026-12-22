---
name: indexing
description: Fix what stops search engines from finding and keeping pages (sitemap, robots.txt, canonical, noindex, error pages, html lang). Use for indexing findings.
---

# Indexing

- **Sitemap:** add one when the check says there is none.
- **robots.txt:** keep what it allows now unless asked to change it, and keep the Sitemap line. Never write `Disallow: /` for all crawlers unless the owner asks to hide the site.
- **noindex:** right for thank-you, legal and test pages. On any other page, say it is hidden from Google and where to change it.
- **Canonical:** each page points to its own public address. One that points elsewhere is right only for a copy of another page.
- **Error pages:** a page that answers an error needs fixing or a redirect; don't list it in the sitemap.
- **lang and viewport:** belong in the site's layout, once for all pages.
- When it can't be changed where you are, say exactly what to change and in which file or setting.
