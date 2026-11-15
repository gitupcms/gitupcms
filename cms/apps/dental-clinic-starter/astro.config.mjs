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
    locales: ["en"],
    defaultLocale: "en",
    routing: { prefixDefaultLocale: false },
  },
  build: { inlineStylesheets: "always" },
  integrations: [
    wuppySeo(),
    sitemap({ filter: sitemapFilter }),
    og(),
    icon({
      include: {
        lucide: [
          "arrow-right",
          "arrow-up-right",
          "award",
          "bot",
          "calendar",
          "building-2",
          "check",
          "chevron-down",
          "chevron-right",
          "chevron-up",
          "clock",
          "file-text",
          "globe",
          "heart-pulse",
          "hotel",
          "languages",
          "mail",
          "map-pin",
          "menu",
          "message-circle",
          "monitor",
          "phone",
          "plane",
          "play",
          "plus",
          "quote",
          "shield-check",
          "sparkles",
          "star",
          "stethoscope",
          "users",
          "x",
        ],
        "simple-icons": [
          "facebook",
          "google",
          "instagram",
          "whatsapp",
          "youtube",
        ],
      },
    }),
  ],
  vite: { plugins: [tailwindcss()] },
});
