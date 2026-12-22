---
name: geo
description: Make a site easy for AI assistants (ChatGPT, Claude, Perplexity) to understand and cite, with llms.txt and structured data (JSON-LD). Use for a missing llms.txt, and missing or broken schema.
---

# GEO

## llms.txt

- Follows llmstxt.org: `# Site name`, then `> one-line summary`, then `## Sections` with `- [Page title](url): one line`.
- Link the main pages only: services, about, contact, the best articles. Leave out legal and thank-you pages.
- Each line says what the page answers, not its title again.

## Structured data

- One JSON-LD object per page with `"@context": "https://schema.org"` and the type that fits: Organization or WebSite for the home page, AboutPage, ContactPage, Service, Article or BlogPosting. FAQPage only when the page shows questions and answers.
- Only facts the page states. Never invent ratings, prices, addresses or opening hours.
- Use the public address in URLs, never a local one.
- Broken schema: fix the JSON and keep the facts it had.
