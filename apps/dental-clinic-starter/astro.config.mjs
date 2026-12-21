import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import icon from "astro-icon";
import og from "astro-og";
import sitemapFilter from "./src/components/gitupcms/sitemap-filter.mjs";
import gitupcmsSeo from "./src/components/gitupcms/seo.mjs";

export default defineConfig({
  site: "https://example.com",
  output: "static",
  i18n: {
    locales: ["en", "de", "fr", "es", "pt", "it", "tr", "ar"],
    defaultLocale: "en",
    routing: { prefixDefaultLocale: false },
  },
  build: { inlineStylesheets: "always" },
  integrations: [
    gitupcmsSeo(),
    sitemap({ filter: sitemapFilter }),
    og(),
    icon(),
  ],
  vite: { plugins: [tailwindcss()] },
});
