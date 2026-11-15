import { defineConfig, fontProviders } from "astro/config";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import icon from "astro-icon";
import og from "astro-og";
import sitemapFilter from "./src/components/gitupcms/sitemap-filter.mjs";
import gitupcmsSeo from "./src/components/gitupcms/seo.mjs";

// https://astro.build/config
export default defineConfig({
  site: "https://example.com",
  output: "static",
  // One language is enough for a code-first SaaS starter. Add a locale here and
  // in src/content/site/<locale>.json when the project needs translations.
  i18n: {
    locales: ["en"],
    defaultLocale: "en",
    routing: { prefixDefaultLocale: false },
  },
  build: { inlineStylesheets: "always" },
  fonts: [
    {
      provider: fontProviders.local(),
      name: "Geist",
      cssVariable: "--font-sans",
      options: {
        variants: [
          {
            src: ["./public/font/geist-latin.woff2"],
            weight: "400 700",
            unicodeRange: ["U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD"],
          },
        ],
      },
    },
    {
      provider: fontProviders.local(),
      name: "Source Serif 4",
      cssVariable: "--font-display",
      options: {
        variants: [
          {
            src: ["./public/font/source-serif-4-latin.woff2"],
            weight: "400 700",
            unicodeRange: ["U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD"],
          },
        ],
      },
    },
  ],
  integrations: [
    gitupcmsSeo(),
    sitemap({ filter: sitemapFilter }),
    og(),
    icon({
      include: {
        lucide: [
          "arrow-right",
          "arrow-up-right",
          "book-a",
          "bot",
          "building-2",
          "check",
          "chevron-down",
          "chevron-right",
          "chevron-up",
          "copy",
          "database",
          "file-code",
          "git-compare-arrows",
          "globe",
          "git-commit",
          "git-branch",
          "eye",
          "history",
          "laptop",
          "menu",
          "mouse-pointer-click",
          "newspaper",
          "pen-line",
          "plus",
          "puzzle",
          "quote",
          "rocket",
          "search-check",
          "sparkles",
          "terminal",
          "square-kanban",
          "square-pen",
          "square-terminal",
          "wrench",
          "users",
          "x",
        ],
        "simple-icons": [
          "anthropic",
          "astro",
          "claude",
          "cloudflare",
          "cursor",
          "discord",
          "docusaurus",
          "eleventy",
          "gatsby",
          "github",
          "googlesearchconsole",
          "hermes",
          "hugo",
          "jekyll",
          "netlify",
          "nextdotjs",
          "nuxt",
          "openai",
          "opencode",
          "plausibleanalytics",
          "supabase",
          "svelte",
          "tanstack",
          "vercel",
          "users",
          "x",
          "zola",
        ],
      },
    }),
  ],
  vite: { plugins: [tailwindcss()] },
});
