import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import icon from "astro-icon";
import og from "astro-og";
import sitemapFilter from "./src/components/wuppy/sitemap-filter.mjs";
import wuppySeo from "./src/components/wuppy/seo.mjs";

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
    wuppySeo(),
    sitemap({ filter: sitemapFilter }),
    og(),
    icon(),
  ],
  vite: { plugins: [tailwindcss()] },
});
