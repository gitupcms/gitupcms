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
  // Every language the starter has content for. Gitupcms keeps the ones picked when the site is
  // created (and deletes the others' content); Configure site → Languages edits this later.
  i18n: {
    locales: ["en", "de", "fr", "es", "it", "pt-br", "ja", "ko", "zh-cn", "zh-tw", "ar", "hi", "ru", "nl", "sv", "da", "nb", "fi", "pl", "tr", "cs", "uk", "id", "th", "vi"],
    defaultLocale: "en",
    routing: { prefixDefaultLocale: false },
  },
  build: { inlineStylesheets: "always" },
  fonts: [
    {
      provider: fontProviders.local(),
      name: "Space Grotesk",
      cssVariable: "--font-sans",
      options: {
        // Latin only: other scripts (Cyrillic, Arabic, CJK, Devanagari, Thai) use the system font.
        variants: [
          {
            src: ["./public/font/space-grotesk-latin-variable.woff2"],
            weight: "300 700",
            unicodeRange: ["U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD"],
          },
          {
            src: ["./public/font/space-grotesk-latin-ext-variable.woff2"],
            weight: "300 700",
            unicodeRange: ["U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF"],
          },
        ],
      },
    },
  ],
  integrations: [
    gitupcmsSeo(),
    sitemap({ filter: sitemapFilter }),
    og(),
    icon({ include: { lucide: ["arrow-right", "clock-3", "mail", "map-pin", "phone"], "simple-icons": ["facebook", "instagram", "youtube"] } }),
  ],
  vite: { plugins: [tailwindcss()] },
});
